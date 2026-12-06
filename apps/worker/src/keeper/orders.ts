import { JOBS, type Network, orderVaultAbi } from "@kakehiki/core";
import {
  jobPrices,
  openOrderIds,
  PRIORITY,
  readOrder,
  readWhbarUsdcPool,
  type Sender,
  tradeToPrice,
  usdPerHbarToSqrtPriceX96,
} from "@kakehiki/hedera";
import { wantPool } from "../house/pool-demand";

/** A fill sized to stop this far short of the order's price, so the fee and rounding still leave it at its limit. */
const FILL_SHARE = 90n;
/** An order the relay said can't fill yet is looked at again after this. */
const RETRY_AFTER_MS = 60_000;

interface Fill {
  id: number;
  atMs: number;
  hash: string;
  amountIn: string;
}

/**
 * Fills OrderVault's open orders once the pool reaches them (A11 keeper): anyone may call `fill`, and the vault
 * swaps at no worse than the order's own price, so the keeper only picks the size. Each fill is sized from the
 * pool's liquidity to move the price 90% of the way to the order's limit; the relay's estimate refuses a fill that
 * would land under it, and nothing is sent. Expired orders are cancelled back to their owners. Paid by the House;
 * the vault's own Hedera schedule sweeps the same orders when this worker is down.
 */
export class OrderKeeper {
  private busy = false;
  private waitUntil = new Map<number, number>();
  lastError: { atMs: number; message: string } | null = null;
  lastFill: Fill | null = null;
  fills = 0;
  refused: { id: number; error: string; atMs: number } | null = null;
  held: { gapBps: number; atMs: number } | null = null;
  open = 0;

  constructor(
    private readonly network: Network,
    private readonly signer: Sender,
  ) {}

  get health() {
    return {
      open: this.open,
      fills: this.fills,
      lastFill: this.lastFill,
      refused: this.refused,
      held: this.held,
      lastError: this.lastError,
    };
  }

  async tick(): Promise<void> {
    const jobs = JOBS[this.network];
    if (!jobs || this.busy) return;
    this.busy = true;
    try {
      const ids = await openOrderIds(this.network);
      this.open = ids.length;
      if (ids.length === 0) return;
      const nowMs = Date.now();
      const nowS = BigInt(Math.floor(nowMs / 1000));
      const live: { id: number; o: Awaited<ReturnType<typeof readOrder>> }[] = [];
      for (const id of ids) {
        if ((this.waitUntil.get(id) ?? 0) > nowMs) continue;
        const o = await readOrder(this.network, id);
        if (o.status !== 1) continue;
        // An expired order is refunded whatever the pool is doing: a refund swaps nothing.
        if (o.expiresAt !== 0n && nowS >= o.expiresAt) {
          await this.send(id, "cancel", [BigInt(id), 0n]);
          continue;
        }
        live.push({ id, o });
      }
      if (live.length === 0) return;
      const [prices, pool] = await Promise.all([
        jobPrices(this.network, jobs),
        readWhbarUsdcPool(this.network),
      ]);
      // Past the vault's guard every fill reverts; the House pool keeper brings the pool back first.
      if (prices.gapBps > jobs.maxGapBps) {
        this.held = { gapBps: prices.gapBps, atMs: Date.now() };
        // Ask for the pool back only when an order would fill at the oracle's price, not for every open order.
        const oracleE8 = BigInt(Math.round(prices.oraclePrice * 1e8));
        if (live.some(({ o }) => (o.buyHbar ? oracleE8 <= o.limitE8 : oracleE8 >= o.limitE8)))
          wantPool(this.network);
        return;
      }
      this.held = null;
      if (!pool || pool.liquidity === 0n) return;
      const poolE8 = BigInt(Math.round(prices.poolPrice * 1e8));
      for (const { id, o } of live) {
        const atPrice = o.buyHbar ? poolE8 <= o.limitE8 : poolE8 >= o.limitE8;
        if (!atPrice) continue;
        const target = usdPerHbarToSqrtPriceX96(o.limitE8, 8, pool.whbarIsToken0);
        const move = tradeToPrice(pool.liquidity, pool.sqrtPriceX96, target, pool.fee);
        const left = o.amountIn - o.filledIn;
        const sized = (move.amountIn * FILL_SHARE) / 100n;
        const maxIn = sized > 0n && sized < left ? sized : left;
        await this.send(id, "fill", [BigInt(id), maxIn]);
        // One fill a pass: the pool has moved, so the next order is sized from a fresh read.
        break;
      }
      this.lastError = null;
    } catch (error) {
      this.lastError = { atMs: Date.now(), message: error instanceof Error ? error.message : String(error) };
      console.error(`[orders:${this.network}]`, this.lastError.message);
    } finally {
      this.busy = false;
    }
  }

  private async send(id: number, fn: "fill" | "cancel", args: readonly [bigint, bigint]): Promise<void> {
    const jobs = JOBS[this.network];
    if (!jobs) return;
    const result =
      fn === "fill"
        ? await this.signer.send(
            { address: jobs.OrderVault.address, abi: orderVaultAbi, functionName: "fill", args },
            PRIORITY.admin,
          )
        : await this.signer.send(
            {
              address: jobs.OrderVault.address,
              abi: orderVaultAbi,
              functionName: "cancel",
              args: [args[0], args[1]],
            },
            PRIORITY.admin,
          );
    if (result.kind === "refused") {
      this.refused = { id, error: result.error, atMs: Date.now() };
      this.waitUntil.set(id, Date.now() + RETRY_AFTER_MS);
      return;
    }
    if (fn === "fill" && result.success) {
      this.fills++;
      this.lastFill = { id, atMs: Date.now(), hash: result.hash, amountIn: args[1].toString() };
    }
    if (!result.success) this.waitUntil.set(id, Date.now() + RETRY_AFTER_MS);
  }
}
