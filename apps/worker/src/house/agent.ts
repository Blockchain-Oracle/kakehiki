import { decide, decidePool, type HouseView, type Intent, type PoolIntent } from "@kakehiki/agents";
import {
  ASSETS,
  CADENCES,
  type Check,
  type Feed,
  HOUSE_RULES,
  houseVaultAbi,
  liveAnchorNav,
  PRICE_RULES,
  roundBookAbi,
  SUPRA_PAIRS,
  USDC_DECIMALS,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import {
  type EvmSigner,
  deviationBps as gap,
  PRIORITY,
  publicClient,
  rangeUsd,
  readChainlink,
  readWhbarUsdcPool,
  type Sender,
  type SendResult,
  tradeStart,
  usdPerHbarToSqrtPriceX96,
  weibarsToHbar,
} from "@kakehiki/hedera";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Decided, DecisionInput, DecisionLog } from "../agents/decisions";
import type { Market, Role } from "../market";
import { assetIndex } from "../market";
import type { ProofStore } from "../prices/proof-store";
import { poolWanted } from "./pool-demand";
import { houseNftSerials } from "./positions";
import {
  balancesOf,
  dryRunUsdcForHbar,
  type HousePosition,
  moveRange,
  poolTradeSize,
  readPosition,
  swapUsdcForHbar,
  tradePoolTo,
} from "./saucer";
import { measureSigma } from "./sigma";

const TINYBARS_PER_HBAR = 100_000_000n;
/** A decision it couldn't act on is written again at most this often while the reason stands. */
const BLOCKED_AGAIN_MS = 60 * 60 * 1000;
/** How long a failed dry run of the float swap counts as "can't refill" before the next tick tries again. */
const REFILL_RETRY_MS = 5 * 60 * 1000;

export interface HouseHealth {
  lastTickAtMs: number;
  lastPoolTickAtMs: number;
  decisions: number;
  lastDecision: { n: number; action: string; sequence: number; atMs: number } | null;
  lastError: { atMs: number; message: string } | null;
}

/**
 * The House as an agent (A9, A10, D49): it sets σ from the oracle's own volatility, widens its spread and holds new
 * risk as the vault's balance falls, keeps its own HBAR float by swapping USDC on SaucerSwap, and on testnet keeps
 * our pool at the oracle. Every choice is a decision record on its HCS topic before it acts, and an execution
 * record after (F14). It signs with the keeper's signer, so its transactions queue behind fills.
 */
export class HouseAgent {
  readonly health: HouseHealth = {
    lastTickAtMs: 0,
    lastPoolTickAtMs: 0,
    decisions: 0,
    lastDecision: null,
    lastError: null,
  };
  private busy = false;
  private readonly blockedAt = new Map<string, number>();
  /** When a dry run of the float swap last failed: the policy holds new risk near empty while the pool can't refill. */
  private refillFailedAtMs = 0;
  /** The decision acting now (one at a time): if its action throws, it is left open for `reconcile`. */
  private acting: Decided | null = null;

  constructor(
    private readonly db: Db,
    private readonly market: Market,
    private readonly role: Role,
    private readonly signer: EvmSigner,
    private readonly store: ProofStore,
    private readonly log: DecisionLog,
  ) {}

  private get book() {
    return { address: this.market.contracts.RoundBook.address, abi: roundBookAbi } as const;
  }

  private get vault() {
    return { address: this.market.contracts.HouseVault.address, abi: houseVaultAbi } as const;
  }

  /** Pricing, safety and float, once a minute. */
  async tick(): Promise<void> {
    await this.exclusive(async () => {
      // First, close any decision an earlier run left without a result.
      await this.log.reconcile();
      const view = await this.read();
      for (const intent of decide(view)) await this.run(intent, view);
      this.health.lastTickAtMs = Date.now();
    });
  }

  /** Our testnet pool against the oracle, twice a minute (A10). */
  async poolTick(): Promise<void> {
    await this.exclusive(async () => {
      const hbar = this.store.latest(SUPRA_PAIRS.HBAR);
      const pool = await readWhbarUsdcPool(this.market.network);
      if (!hbar || !pool) return;
      const position = await this.currentPosition();
      // With no liquidity at the pool's price, a trade back starts at our range's nearest edge (A10).
      const start = tradeStart(pool, position);
      if (!start) return;
      const through = { ...pool, ...start };
      const oracleUsd = Number(hbar.observation.price) / 10 ** hbar.observation.decimals;
      const [lowUsd, highUsd] = position
        ? rangeUsd(position.tickLower, position.tickUpper, pool.whbarIsToken0)
        : [0, 0];
      const balances = await balancesOf(this.market.network, this.signer.address);
      const keep = BigInt(HOUSE_RULES.float.targetHbar) * TINYBARS_PER_HBAR;
      const spare = {
        tinybars: balances.tinybars > keep ? balances.tinybars - keep : 0n,
        usdc: balances.usdc,
      };
      const target = usdPerHbarToSqrtPriceX96(
        hbar.observation.price,
        hbar.observation.decimals,
        pool.whbarIsToken0,
      );
      const size = poolTradeSize(through, target, { maxHbarIn: spare.tinybars, maxUsdcIn: spare.usdc });
      const tradeUsd = size.whbarIn
        ? (Number(size.amountIn) / Number(TINYBARS_PER_HBAR)) * oracleUsd
        : Number(size.amountIn) / 10 ** USDC_DECIMALS;
      const intent = decidePool({
        poolUsd: pool.usdPerHbar,
        oracleUsd,
        oracleAgeMs: Date.now() - hbar.observation.timestampMs,
        range: position ? { lowUsd, highUsd, liquidity: position.liquidity } : null,
        spare,
        tradeUsd,
        jobsWaiting: poolWanted(this.market.network, HOUSE_RULES.pool.jobsWaitS * 1000),
      });
      if (intent)
        await this.runPool(intent, { pool, through, position, oracleUsd, hbar: hbar.observation, spare });
      this.health.lastPoolTickAtMs = Date.now();
    });
  }

  private async exclusive(work: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await work();
      this.health.lastError = null;
    } catch (error) {
      if (this.acting) this.log.interrupted(this.acting);
      this.acting = null;
      this.health.lastError = { atMs: Date.now(), message: describe(error) };
      console.error(`[house:${this.market.network}]`, this.health.lastError.message);
    } finally {
      this.busy = false;
    }
  }

  private async read(): Promise<HouseView> {
    const client = publicClient(this.market.network);
    const now = Date.now();
    const cadences = Object.values(CADENCES);
    const [
      nav,
      principal,
      anchorNav,
      anchorAt,
      houseHold,
      reserved,
      sigmaBps,
      spread,
      measured,
      chainlink,
      balances,
      changedAt,
      tilt,
      halfStep,
      skew,
      flow,
    ] = await Promise.all([
      client.readContract({ ...this.vault, functionName: "nav" }),
      client.readContract({ ...this.vault, functionName: "principal" }),
      client.readContract({ ...this.vault, functionName: "anchorNav" }),
      client.readContract({ ...this.vault, functionName: "anchorAt" }),
      client.readContract({ ...this.vault, functionName: "houseHold" }),
      client.readContract({ ...this.vault, functionName: "reserved" }),
      Promise.all(
        ASSETS.map((_, i) => client.readContract({ ...this.book, functionName: "sigmaBps", args: [i] })),
      ),
      Promise.all(
        ASSETS.map((_, i) => client.readContract({ ...this.book, functionName: "houseSpread", args: [i] })),
      ),
      measureSigma(this.db, this.market.network, now),
      Promise.all(ASSETS.map((asset) => readChainlink(this.market.network, asset))),
      balancesOf(this.market.network, this.signer.address),
      this.sigmaChangedAt(),
      Promise.all(
        ASSETS.map((_, i) =>
          Promise.all(
            cadences.map((cadence) =>
              client.readContract({ ...this.book, functionName: "tilt", args: [i, cadence] }),
            ),
          ),
        ),
      ),
      Promise.all(
        ASSETS.map((_, i) => client.readContract({ ...this.book, functionName: "halfStep", args: [i] })),
      ),
      Promise.all(
        ASSETS.map((_, i) => client.readContract({ ...this.book, functionName: "houseSkew", args: [i] })),
      ),
      this.flow(now),
    ]);
    const nowS = Math.floor(now / 1000);
    // Against a Chainlink answer young enough for the quoting band (D43, D49); older and there is no comparison.
    const deviation = ASSETS.map((asset, i) => {
      const latest = this.store.latest(SUPRA_PAIRS[asset]);
      const cl = chainlink[i];
      if (!latest || !cl || nowS - cl.updatedAt > PRICE_RULES.quoteBandMaxAgeS) return null;
      return gap(latest.observation.price, latest.observation.decimals, cl.answer, cl.decimals);
    });
    const hbarPrice = this.store.latest(SUPRA_PAIRS.HBAR);
    const fresh =
      hbarPrice && now - hbarPrice.observation.timestampMs < HOUSE_RULES.pool.oracleMaxAgeS * 1000;
    return {
      nowMs: now,
      nav,
      principal,
      // The anchor the vault will hold at its next new-risk call, so a hold can end once a loss leaves the window.
      anchorNav: liveAnchorNav(nav, anchorNav, anchorAt, nowS),
      houseHold,
      reserved,
      sigmaBps: sigmaBps.map(Number),
      spread,
      measured: ASSETS.map((asset) => measured[asset]),
      deviationBps: deviation,
      sigmaChangedAtMs: changedAt,
      tilt,
      halfStep,
      skew,
      flow,
      oracleUsd: ASSETS.map((asset) => {
        const latest = this.store.latest(SUPRA_PAIRS[asset]);
        if (!latest || now - latest.observation.timestampMs > HOUSE_RULES.tilt.oracleMaxAgeS * 1000)
          return null;
        return Number(latest.observation.price) / 10 ** latest.observation.decimals;
      }),
      hbar: Number(balances.tinybars) / Number(TINYBARS_PER_HBAR),
      usdc: balances.usdc,
      usdPerHbar: fresh ? Number(hbarPrice.observation.price) / 10 ** hbarPrice.observation.decimals : null,
      refillFails: Date.now() - this.refillFailedAtMs < REFILL_RETRY_MS,
    };
  }

  /** Each asset's entries over the one-sided window, from the indexed positions of this version: stake per side. */
  private async flow(nowMs: number): Promise<{ up: bigint; down: bigint; entries: number }[]> {
    const rows = await this.db.execute<{ asset: string; side: "up" | "down"; n: string; stake: string }>(sql`
      select r.asset, p.side, count(*) as n, sum(p.stake) as stake
      from positions p
      join rounds r on r.net = p.net and r.version = p.version and r.idx = p.round_idx
      where p.net = ${this.market.network} and p.version = ${this.market.version}
        and p.entered_at_ms > ${nowMs - HOUSE_RULES.oneSided.windowS * 1000}
      group by 1, 2
    `);
    return ASSETS.map((asset) => {
      const of = (side: "up" | "down") => rows.rows.find((r) => r.asset === asset && r.side === side);
      const up = of("up");
      const down = of("down");
      return {
        up: BigInt(up?.stake ?? 0),
        down: BigInt(down?.stake ?? 0),
        entries: Number(up?.n ?? 0) + Number(down?.n ?? 0),
      };
    });
  }

  /** When σ last changed on chain per asset, from the indexed `SigmaSet` events of this version. */
  private async sigmaChangedAt(): Promise<(number | null)[]> {
    const rows = await this.db
      .select({ args: schema.contractEvents.args, atMs: schema.contractEvents.atMs })
      .from(schema.contractEvents)
      .where(
        and(
          eq(schema.contractEvents.net, this.market.network),
          eq(schema.contractEvents.version, this.market.version),
          eq(schema.contractEvents.name, "SigmaSet"),
        ),
      )
      .orderBy(desc(schema.contractEvents.atMs))
      .limit(50);
    return ASSETS.map((_, i) => rows.find((r) => Number(r.args.asset) === i)?.atMs ?? null);
  }

  private feedsFor(assets: readonly (typeof ASSETS)[number][]): Feed[] {
    return assets.flatMap((asset) => {
      const latest = this.store.latest(SUPRA_PAIRS[asset]);
      return latest
        ? [
            {
              src: `supra:${SUPRA_PAIRS[asset]}`,
              price: latest.observation.price.toString(),
              ms: latest.observation.timestampMs,
            },
          ]
        : [];
    });
  }

  private async run(intent: Intent, view: HouseView): Promise<void> {
    const snapshot = { ...view } as unknown as Record<string, unknown>;
    switch (intent.kind) {
      case "sigma": {
        const decided = await this.decide({
          outcome: "act",
          action: "set_sigma",
          market: intent.asset,
          size: String(intent.to),
          px: String(intent.from),
          why: intent.why,
          checks: intent.checks,
          feeds: this.feedsFor([intent.asset]),
          model: null,
          inputs: snapshot,
        });
        const result = await decided.sender.send(
          { ...this.book, functionName: "setSigma", args: [assetIndex(intent.asset), intent.to] },
          PRIORITY.admin,
        );
        await this.executed(decided, result, async () =>
          String(
            await publicClient(this.market.network).readContract({
              ...this.book,
              functionName: "sigmaBps",
              args: [assetIndex(intent.asset)],
            }),
          ),
        );
        return;
      }
      case "spread": {
        const decided = await this.decide({
          outcome: "act",
          action: "set_spread",
          market: intent.asset,
          size: intent.to.toString(),
          px: intent.from.toString(),
          why: intent.why,
          checks: intent.checks,
          feeds: this.feedsFor([intent.asset]),
          model: null,
          inputs: snapshot,
        });
        const result = await decided.sender.send(
          { ...this.book, functionName: "setSpread", args: [assetIndex(intent.asset), intent.to] },
          PRIORITY.admin,
        );
        await this.executed(decided, result, async () =>
          String(
            await publicClient(this.market.network).readContract({
              ...this.book,
              functionName: "houseSpread",
              args: [assetIndex(intent.asset)],
            }),
          ),
        );
        return;
      }
      case "skew": {
        const decided = await this.decide({
          outcome: "act",
          action: "set_skew",
          market: intent.asset,
          size: intent.to.toString(),
          px: intent.from.toString(),
          why: intent.why,
          checks: intent.checks,
          feeds: this.feedsFor([intent.asset]),
          model: null,
          inputs: snapshot,
        });
        const result = await decided.sender.send(
          { ...this.book, functionName: "setSkew", args: [assetIndex(intent.asset), intent.to] },
          PRIORITY.admin,
        );
        await this.executed(decided, result, async () =>
          String(
            await publicClient(this.market.network).readContract({
              ...this.book,
              functionName: "houseSkew",
              args: [assetIndex(intent.asset)],
            }),
          ),
        );
        return;
      }
      case "tilt": {
        const series = `${intent.asset} ${intent.cadence / 60}m`;
        const decided = await this.decide({
          outcome: "act",
          action: "set_tilt",
          market: series,
          size: intent.to.toString(),
          px: intent.from.toString(),
          why: intent.why,
          checks: intent.checks,
          feeds: this.feedsFor([intent.asset]),
          model: null,
          inputs: snapshot,
        });
        const result = await decided.sender.send(
          {
            ...this.book,
            functionName: "setTilt",
            args: [assetIndex(intent.asset), intent.cadence, intent.to],
          },
          PRIORITY.admin,
        );
        await this.executed(decided, result, async () =>
          String(
            await publicClient(this.market.network).readContract({
              ...this.book,
              functionName: "tilt",
              args: [assetIndex(intent.asset), intent.cadence],
            }),
          ),
        );
        return;
      }
      case "hold": {
        const decided = await this.decide({
          outcome: "act",
          action: intent.held ? "hold_new_risk" : "resume_new_risk",
          market: "vault",
          size: String(intent.held),
          px: String(view.houseHold),
          why: intent.why,
          checks: intent.checks,
          feeds: [],
          model: null,
          inputs: snapshot,
        });
        // A hold protects the vault, so it goes ahead of price records and payouts.
        const result = await decided.sender.send(
          { ...this.vault, functionName: "setHouseHold", args: [intent.held] },
          intent.held ? PRIORITY.price : PRIORITY.admin,
        );
        await this.executed(decided, result, async () =>
          String(
            await publicClient(this.market.network).readContract({
              ...this.vault,
              functionName: "houseHold",
            }),
          ),
        );
        return;
      }
      case "float": {
        const minTinybars = BigInt(Math.floor(intent.minHbar * 1e8));
        // A refill the pool can't pay is never decided: it would only write two records and send nothing.
        const dry = await dryRunUsdcForHbar(
          this.market.network,
          this.signer.address,
          intent.usdcIn,
          minTinybars,
        );
        if (!dry.ok) {
          this.refillFailedAtMs = Date.now();
          await this.blocked(
            "swap",
            "USDC→HBAR",
            "Float low, but our WHBAR/USDC pool can't pay that much HBAR within 1% of the oracle: it holds too little HBAR. Waiting for HBAR sent to the House",
            [
              ...intent.checks,
              {
                name: "pool pays the swap",
                limit: `≥ ${intent.minHbar.toFixed(2)} HBAR`,
                value: dry.error,
                pass: false,
              },
            ],
            snapshot,
          );
          return;
        }
        this.refillFailedAtMs = 0;
        const decided = await this.decide({
          outcome: "act",
          action: "swap",
          market: "USDC→HBAR",
          size: intent.usdcIn.toString(),
          px: view.usdPerHbar === null ? null : String(view.usdPerHbar),
          why: intent.why,
          checks: intent.checks,
          feeds: this.feedsFor(["HBAR"]),
          model: null,
          inputs: snapshot,
        });
        const before = await balancesOf(this.market.network, this.signer.address);
        const result = await swapUsdcForHbar(decided.sender, intent.usdcIn, minTinybars);
        await this.executed(decided, result, async () => {
          const after = await balancesOf(this.market.network, this.signer.address);
          return `${weibarsToHbar((after.tinybars - before.tinybars) * 10n ** 10n).toFixed(4)} HBAR net of gas`;
        });
        return;
      }
      case "blocked":
        await this.blocked(intent.action, intent.market, intent.why, intent.checks, snapshot);
    }
  }

  private async runPool(
    intent: PoolIntent,
    at: {
      pool: NonNullable<Awaited<ReturnType<typeof readWhbarUsdcPool>>>;
      /** The pool as the trade meets it: from our range's edge when the pool's price has left it. */
      through: NonNullable<Awaited<ReturnType<typeof readWhbarUsdcPool>>>;
      position: HousePosition | null;
      oracleUsd: number;
      hbar: { price: bigint; decimals: number; timestampMs: number };
      spare: { tinybars: bigint; usdc: bigint };
    },
  ): Promise<void> {
    const inputs = {
      poolUsd: at.pool.usdPerHbar,
      sqrtPriceX96: at.pool.sqrtPriceX96,
      liquidity: at.pool.liquidity,
      tradeFromSqrtPriceX96: at.through.sqrtPriceX96,
      tradeLiquidity: at.through.liquidity,
      oracleUsd: at.oracleUsd,
      position: at.position,
      spareTinybars: at.spare.tinybars,
      usdc: at.spare.usdc,
    } as unknown as Record<string, unknown>;
    if (intent.kind === "blocked") {
      await this.blocked("pool_trade", "WHBAR/USDC", intent.why, intent.checks, inputs);
      return;
    }
    const feeds: Feed[] = [
      { src: `supra:${SUPRA_PAIRS.HBAR}`, price: at.hbar.price.toString(), ms: at.hbar.timestampMs },
      { src: `pool:${at.pool.address}`, price: at.pool.sqrtPriceX96.toString(), ms: Date.now() },
    ];
    const keep = BigInt(HOUSE_RULES.float.targetHbar) * TINYBARS_PER_HBAR;
    if (intent.kind === "move_range") {
      if (!at.position) return;
      const decided = await this.decide({
        outcome: "act",
        action: "move_range",
        market: "WHBAR/USDC",
        size: `±${HOUSE_RULES.pool.rangeBps / 100}%`,
        px: String(at.oracleUsd),
        why: intent.why,
        checks: intent.checks,
        feeds,
        model: null,
        inputs,
      });
      const moved = await moveRange(
        decided.sender,
        at.position,
        at.oracleUsd,
        HOUSE_RULES.pool.rangeBps,
        keep,
      );
      const last = moved.minted ?? moved.removed;
      await this.executed(decided, last, async () => `ticks ${moved.tickLower}…${moved.tickUpper}`, [
        moved.removed,
        moved.minted,
      ]);
      return;
    }
    const target = usdPerHbarToSqrtPriceX96(at.hbar.price, at.hbar.decimals, at.pool.whbarIsToken0);
    const decided = await this.decide({
      outcome: "act",
      action: "pool_trade",
      market: "WHBAR/USDC",
      size: String(intent.driftBps),
      px: String(at.pool.usdPerHbar),
      why: intent.why,
      checks: intent.checks,
      feeds,
      model: null,
      inputs,
    });
    const traded = await tradePoolTo(decided.sender, at.through, target, {
      maxHbarIn: at.spare.tinybars,
      maxUsdcIn: at.spare.usdc,
    });
    if ("blocked" in traded) {
      await this.close(decided, { status: "skipped", tx: null, fee: null, fill: traded.blocked });
      return;
    }
    await this.executed(decided, traded.result, async () => {
      const after = await readWhbarUsdcPool(this.market.network);
      return `${traded.tokenIn} in ${traded.amountIn}; pool now $${after?.usdPerHbar.toFixed(6)}`;
    });
  }

  private async currentPosition(): Promise<HousePosition | null> {
    const serials = await houseNftSerials(this.market.network, this.role.accountId);
    const positions = await Promise.all(serials.map((s) => readPosition(this.market.network, s)));
    return positions.filter((p) => p.liquidity > 0n).sort((a, b) => Number(b.serial - a.serial))[0] ?? null;
  }

  /**
   * Writes the decision record; for one it acts on, also gives the signer to act with, which stores each
   * transaction's hash on the decision before sending it.
   */
  private async decide(input: DecisionInput): Promise<Decided & { sender: Sender }> {
    const decided = await this.log.decide(input);
    if (input.outcome === "act") this.acting = decided;
    this.health.decisions += 1;
    this.health.lastDecision = {
      n: decided.n,
      action: input.action,
      sequence: decided.sequence,
      atMs: Date.now(),
    };
    return {
      ...decided,
      sender: this.signer.observed({ onSigned: (hash) => this.log.sent(decided, hash) }),
    };
  }

  private async close(decided: Decided, result: Parameters<DecisionLog["executed"]>[1]): Promise<void> {
    await this.log.executed(decided, result);
    this.acting = null;
  }

  /** Writes the execution record: the last transaction's hash, the fee of every one, and what's on chain after. */
  private async executed(
    decided: Decided,
    result: SendResult,
    readFill: () => Promise<string>,
    all: (SendResult | null)[] = [result],
  ): Promise<void> {
    const fee = all.reduce((sum, r) => sum + (r?.kind === "mined" ? r.feeWeibars : 0n), 0n);
    if (result.kind === "refused") {
      await this.close(decided, { status: "refused", tx: null, fee: null, fill: result.error });
      return;
    }
    await this.close(decided, {
      status: result.success ? "done" : "failed",
      tx: result.hash,
      fee: weibarsToHbar(fee).toFixed(6),
      fill: result.success ? (await readFill()).slice(0, 120) : "reverted",
    });
  }

  /** A choice it couldn't act on, written once per reason per hour so the record says why without flooding it. */
  private async blocked(
    action: string,
    market: string | null,
    why: string,
    checks: Check[],
    inputs: Record<string, unknown>,
  ): Promise<void> {
    const key = `${action}:${why}`;
    const last = this.blockedAt.get(key);
    if (last !== undefined && Date.now() - last < BLOCKED_AGAIN_MS) return;
    this.blockedAt.set(key, Date.now());
    await this.decide({
      outcome: "blocked",
      action,
      market,
      size: null,
      px: null,
      why,
      checks,
      feeds: [],
      model: null,
      inputs,
    });
  }
}

/** An error and its causes on one line: a failed query's own message is the database's, under the driver's. */
function describe(error: unknown): string {
  const parts: string[] = [];
  for (let e: unknown = error; e && parts.length < 4; e = (e as { cause?: unknown }).cause) {
    parts.push(e instanceof Error ? (e.message.split("\n")[0] ?? "") : String(e));
  }
  return parts.join(" ← ");
}

/**
 * The House's row among the agents (kind `house`), made on first boot and kept pointing at its account and topic:
 * its decisions sit beside every other agent's, on the same pages. It owns itself: we run it, nobody signs for it.
 */
export async function houseAgentId(db: Db, role: Role, evmAddress: `0x${string}`): Promise<string> {
  if (!role.topicId) throw new Error("The House has no decision topic");
  const [row] = await db
    .insert(schema.agents)
    .values({
      net: role.network,
      ownerAccount: role.accountId,
      kind: "house",
      name: "The House",
      autonomy: "auto",
      state: "active",
      isHouse: true,
      accountId: role.accountId,
      evmAddress: evmAddress.toLowerCase(),
      decisionTopicId: role.topicId,
    })
    .onConflictDoUpdate({
      target: [schema.agents.net, schema.agents.accountId],
      set: { decisionTopicId: role.topicId, evmAddress: evmAddress.toLowerCase(), state: "active" },
    })
    .returning({ id: schema.agents.id });
  if (!row) throw new Error("The House's agent row wasn't stored");
  return row.id;
}
