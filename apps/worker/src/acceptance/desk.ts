/**
 * A trader's desk for the acceptance runs: one plain testnet account (`create-role --role trader`) trading the
 * deployed market the way the app will, through the same contracts and the same quote math (`quote.liveAsk`).
 * Reads go to the relay and the mirror node, never to the worker's database, so a run checks the chain itself.
 */
import {
  ASSETS,
  type Asset,
  currentDeployment,
  type EntityId,
  entityIdToEvmAddress,
  houseVaultAbi,
  MARKET,
  NETWORK_CONFIG,
  type Network,
  priceGateAbi,
  quote,
  roundBookAbi,
  SUPRA_PAIRS,
} from "@kakehiki/core";
import {
  type Call,
  EvmSigner,
  fetchSupraProof,
  mirrorGet,
  observationToNumber,
  PRIORITY,
  publicClient,
  type SendResult,
  weibarsToHbar,
} from "@kakehiki/hedera";
import {
  type Abi,
  type ContractFunctionName,
  decodeEventLog,
  encodeEventTopics,
  erc20Abi,
  type Hex,
  parseEventLogs,
} from "viem";
import { z } from "zod";

const WAD = 10n ** 18n;
const POLL_MS = 1_000;
export const S = 1_000;

export const dollars = (units: bigint) => Number(units) / 1e6;
export const share = (wad: bigint) => Number(wad) / 1e18;
const wadOf = (x: number) => BigInt(Math.round(x * 1e6)) * 10n ** 12n;
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, Math.max(ms, 0)));
export const utc = (ms: number) => new Date(ms).toISOString().slice(11, 19);

/** RoundBook's enums, by their order in the contract. */
export const ROUND_STATUS = ["none", "open", "settled", "voided"] as const;
export const POSITION_STATUS = ["none", "open", "paid", "claimable", "refunded", "sold"] as const;
export const REQUEST_STATUS = ["none", "pending", "filled", "not_filled", "expired"] as const;

export interface Sent {
  atMs: number;
  action: string;
  hash: Hex;
  gasUsed: bigint;
  feeHbar: number;
}

/** A position the desk opened, and what became of it. */
export interface Held {
  positionId: bigint;
  asset: Asset;
  cadence: number;
  startTs: number;
  lane: "next" | "live";
  up: boolean;
  stake: bigint;
  payout: bigint;
  price: bigint;
  entryHash: Hex;
  requestId?: bigint;
}

export class Desk {
  /** Every transaction this desk signed, in order. */
  readonly sent: Sent[] = [];
  readonly signer: EvmSigner;
  readonly contracts: NonNullable<ReturnType<typeof currentDeployment>>["contracts"];
  readonly version: string;
  readonly usdc: Hex;
  /** The market's contracts by address, in both forms the mirror may report (EVM and long-zero). */
  private readonly abis = new Map<string, Abi>();

  private constructor(
    readonly network: Network,
    readonly accountId: EntityId,
    privateKey: Hex,
  ) {
    const deployment = currentDeployment(network);
    if (!deployment) throw new Error(`Nothing is deployed on ${network}`);
    this.contracts = deployment.contracts;
    this.version = deployment.version;
    this.signer = new EvmSigner(network, privateKey);
    this.usdc = entityIdToEvmAddress(NETWORK_CONFIG[network].usdc);
    const contracts: [{ address: string; id: string }, Abi][] = [
      [this.contracts.RoundBook, roundBookAbi],
      [this.contracts.PriceGate, priceGateAbi],
      [this.contracts.HouseVault, houseVaultAbi],
    ];
    for (const [contract, abi] of contracts) {
      this.abis.set(contract.address.toLowerCase(), abi);
      this.abis.set(entityIdToEvmAddress(contract.id as EntityId).toLowerCase(), abi);
    }
  }

  /** The trader `create-role --role trader` made: KAKEHIKI_TRADER_<NETWORK>_KEY and _ACCOUNT. */
  static fromEnv(network: Network): Desk {
    const prefix = `KAKEHIKI_TRADER_${network.toUpperCase()}`;
    const accountId = process.env[`${prefix}_ACCOUNT`];
    const key = process.env[`${prefix}_KEY`];
    if (!accountId || !key) throw new Error(`${prefix}_ACCOUNT/KEY are not set`);
    return new Desk(network, accountId as EntityId, (key.startsWith("0x") ? key : `0x${key}`) as Hex);
  }

  get address(): Hex {
    return this.signer.address;
  }

  private get book() {
    return this.contracts.RoundBook.address as Hex;
  }

  private get gate() {
    return this.contracts.PriceGate.address as Hex;
  }

  private get vault() {
    return this.contracts.HouseVault.address as Hex;
  }

  private read<A extends Abi>(address: Hex, abi: A, functionName: string, args: readonly unknown[] = []) {
    return publicClient(this.network).readContract({
      address,
      abi,
      functionName,
      args,
    } as never) as Promise<unknown>;
  }

  /** Sends a call as the trader; a refusal or a revert stops the run with the contract's own error. */
  private async send<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">>(
    action: string,
    call: Call<A, F>,
  ): Promise<SendResult & { kind: "mined" }> {
    const result = await this.signer.send(call, PRIORITY.admin);
    if (result.kind === "refused") {
      throw new Error(`${action} refused: ${result.error}${result.args ? ` ${result.args.join(", ")}` : ""}`);
    }
    this.sent.push({
      atMs: Date.now(),
      action,
      hash: result.hash,
      gasUsed: result.gasUsed,
      feeHbar: weibarsToHbar(result.feeWeibars),
    });
    if (!result.success) throw new Error(`${action} reverted on chain: ${result.hash}`);
    return result;
  }

  // ───────────────────────────── money ─────────────────────────────

  async usdcBalance(): Promise<bigint> {
    return (await this.read(this.usdc, erc20Abi, "balanceOf", [this.address])) as bigint;
  }

  async hbarBalance(): Promise<number> {
    const wei = await publicClient(this.network).getBalance({ address: this.address });
    return weibarsToHbar(wei);
  }

  /** Allows the vault to take up to `amount` for entries, once; skipped while the allowance already covers it. */
  async allowVault(amount: bigint): Promise<void> {
    const allowed = (await this.read(this.usdc, erc20Abi, "allowance", [this.address, this.vault])) as bigint;
    if (allowed >= amount) return;
    await this.send(`approve the vault for ${dollars(amount)} USDC`, {
      address: this.usdc,
      abi: erc20Abi,
      functionName: "approve",
      args: [this.vault, amount],
    });
  }

  async limits(): Promise<{
    perTrade: bigint;
    perPosition: bigint;
    perSide: bigint;
    openRiskCap: bigint;
    minStake: bigint;
  }> {
    const [perTrade, perPosition, perSide, openRiskCap, minStake] = (await this.read(
      this.vault,
      houseVaultAbi,
      "limits",
    )) as readonly bigint[] as [bigint, bigint, bigint, bigint, bigint];
    return { perTrade, perPosition, perSide, openRiskCap, minStake };
  }

  async openRiskRoom(): Promise<bigint> {
    return (await this.read(this.vault, houseVaultAbi, "openRiskRoom")) as bigint;
  }

  // ───────────────────────────── next lane ─────────────────────────────

  /** Calls Up or Down on the next round of a series at the book's quote, accepting 2% less payout for skew moves. */
  async enterNext(asset: Asset, cadence: number, startTs: number, up: boolean, stake: bigint): Promise<Held> {
    const a = ASSETS.indexOf(asset);
    const price = (await this.read(this.book, roundBookAbi, "quoteNext", [a, BigInt(cadence), up])) as bigint;
    const pays = (stake * WAD) / price;
    const result = await this.send(`enter ${asset} ${cadence / 60}m ${up ? "Up" : "Down"} next`, {
      address: this.book,
      abi: roundBookAbi,
      functionName: "enter",
      args: [a, BigInt(cadence), BigInt(startTs), up, stake, (pays * 98n) / 100n],
    });
    const [entered] = parseEventLogs({ abi: roundBookAbi, logs: result.receipt.logs, eventName: "Entered" });
    if (!entered) throw new Error(`enter ${result.hash} emitted no Entered`);
    return {
      positionId: entered.args.position,
      asset,
      cadence,
      startTs,
      lane: "next",
      up,
      stake: entered.args.stake,
      payout: entered.args.payout,
      price: entered.args.price,
      entryHash: result.hash,
    };
  }

  // ───────────────────────────── live lane ─────────────────────────────

  /** A boundary's price on chain: recorded, final, and its value in dollars. */
  async boundary(asset: Asset, ts: number): Promise<{ recorded: boolean; final: boolean; usd: number }> {
    const [price, decimals, , recorded, isFinal] = (await this.read(this.gate, priceGateAbi, "priceAt", [
      SUPRA_PAIRS[asset],
      BigInt(ts),
    ])) as [bigint, bigint, bigint, boolean, boolean];
    return { recorded, final: isFinal, usd: Number(price) / 10 ** Number(decimals) };
  }

  /** Waits until every asset's opening price at `ts` is final, so the live lane is open on its rounds. */
  async untilFinal(assets: readonly Asset[], ts: number, deadlineMs: number): Promise<void> {
    for (;;) {
      const states = await Promise.all(assets.map((asset) => this.boundary(asset, ts)));
      if (states.every((s) => s.final)) return;
      if (Date.now() > deadlineMs) {
        throw new Error(
          `Opening prices at ${utc(ts * S)} not final by ${utc(deadlineMs)}: ${JSON.stringify(states)}`,
        );
      }
      await sleep(POLL_MS * 2);
    }
  }

  /** The round's on-chain index, or 0 while nobody has entered it. */
  async roundIndex(asset: Asset, cadence: number, startTs: number): Promise<number> {
    const id = (await this.read(this.book, roundBookAbi, "roundId", [
      ASSETS.indexOf(asset),
      BigInt(cadence),
      BigInt(startTs),
    ])) as Hex;
    return Number(await this.read(this.book, roundBookAbi, "roundIndex", [id]));
  }

  async round(idx: number): Promise<{
    status: (typeof ROUND_STATUS)[number];
    upWon: boolean;
    book: quote.Book;
    count: number;
  }> {
    const r = (await this.read(this.book, roundBookAbi, "rounds", [idx])) as {
      payUp: bigint;
      payDown: bigint;
      pendUp: bigint;
      pendDown: bigint;
      stakesIn: bigint;
      paidOut: bigint;
      count: number;
      status: number;
      upWon: boolean;
    };
    return {
      status: ROUND_STATUS[r.status] ?? "none",
      upWon: r.upWon,
      count: r.count,
      book: {
        payUp: dollars(r.payUp),
        payDown: dollars(r.payDown),
        pendUp: dollars(r.pendUp),
        pendDown: dollars(r.pendDown),
        stakesIn: dollars(r.stakesIn),
        paidOut: dollars(r.paidOut),
      },
    };
  }

  /** What the live lane charges for a side now: the oracle's latest price against the round's opening price. */
  async liveQuote(
    asset: Asset,
    cadence: number,
    startTs: number,
    up: boolean,
  ): Promise<{ price: number; spot: number; strike: number; tauS: number }> {
    const a = ASSETS.indexOf(asset);
    const [proof, opening, sigmaBps, halfStep, spread, maxSkew, idx, limits] = await Promise.all([
      fetchSupraProof(this.network, [SUPRA_PAIRS[asset]]),
      this.boundary(asset, startTs),
      this.read(this.book, roundBookAbi, "sigmaBps", [a]) as Promise<number>,
      this.read(this.book, roundBookAbi, "halfStep", [a]) as Promise<bigint>,
      this.read(this.book, roundBookAbi, "houseSpread", [a]) as Promise<bigint>,
      this.read(this.book, roundBookAbi, "houseSkew", [a]) as Promise<bigint>,
      this.roundIndex(asset, cadence, startTs),
      this.limits(),
    ]);
    const observation = proof.observations.find((o) => o.pair === SUPRA_PAIRS[asset]);
    if (!observation) throw new Error(`Supra's proof has no ${asset}`);
    const book = idx === 0 ? null : (await this.round(idx)).book;
    const tauS = Math.floor(startTs + cadence - observation.timestampMs / S);
    const spot = observationToNumber(observation);
    const empty = { payUp: 0, payDown: 0, pendUp: 0, pendDown: 0, stakesIn: 0, paidOut: 0 };
    const { price } = quote.liveAsk({
      up,
      spot,
      strike: opening.usd,
      halfStep: share(halfStep),
      sigma: Number(sigmaBps) / 10_000,
      tauSeconds: tauS,
      spread: share(spread),
      skew: quote.bookSkew(book ?? empty, up, dollars(limits.perSide), share(maxSkew)),
    });
    return { price, spot, strike: opening.usd, tauS };
  }

  /**
   * Asks for a live entry at the quote plus `slackCents` (the app sends its quote plus 2¢), waits for anyone to
   * fill or refuse it, and returns how it ended with the fill's details from the mirror.
   */
  async enterLive(
    asset: Asset,
    cadence: number,
    startTs: number,
    up: boolean,
    stake: bigint,
    slackCents = 2,
  ): Promise<{
    requestId: bigint;
    status: (typeof REQUEST_STATUS)[number];
    held: Held | null;
    quoted: number;
  }> {
    const { price: quoted } = await this.liveQuote(asset, cadence, startTs, up);
    const maxPrice = Math.min(quoted + slackCents / 100, MARKET.ceilingPrice);
    const requestId = await this.requestLive(asset, cadence, startTs, up, stake, maxPrice);
    const status = await this.untilSettled(requestId, (MARKET.requestTtlS + 30) * S);
    if (status !== "filled") return { requestId, status, held: null, quoted };
    const fill = await this.fillOf(requestId);
    return {
      requestId,
      status,
      quoted,
      held: {
        positionId: fill.position,
        asset,
        cadence,
        startTs,
        lane: "live",
        up,
        stake: fill.cost,
        payout: fill.payout,
        price: fill.price,
        entryHash: fill.hash,
        requestId,
      },
    };
  }

  async requestLive(
    asset: Asset,
    cadence: number,
    startTs: number,
    up: boolean,
    stake: bigint,
    maxPrice: number,
  ): Promise<bigint> {
    const result = await this.send(
      `request ${asset} ${cadence / 60}m ${up ? "Up" : "Down"} live ≤ ${maxPrice.toFixed(4)}`,
      {
        address: this.book,
        abi: roundBookAbi,
        functionName: "requestEnter",
        args: [ASSETS.indexOf(asset), BigInt(cadence), BigInt(startTs), up, stake, wadOf(maxPrice)],
      },
    );
    const [requested] = parseEventLogs({
      abi: roundBookAbi,
      logs: result.receipt.logs,
      eventName: "EntryRequested",
    });
    if (!requested) throw new Error(`requestEnter ${result.hash} emitted no EntryRequested`);
    return requested.args.request;
  }

  /** Waits until a live request is no longer pending. */
  async untilSettled(requestId: bigint, timeoutMs: number): Promise<(typeof REQUEST_STATUS)[number]> {
    const until = Date.now() + timeoutMs;
    for (;;) {
      const q = (await this.read(this.book, roundBookAbi, "requests", [requestId])) as { status: number };
      const status = REQUEST_STATUS[q.status] ?? "none";
      if (status !== "pending") return status;
      if (Date.now() > until) return status;
      await sleep(POLL_MS);
    }
  }

  /** The `EntryFilled` of a request, from the mirror (the filler is whoever sent it). */
  async fillOf(requestId: bigint): Promise<{
    position: bigint;
    price: bigint;
    payout: bigint;
    cost: bigint;
    refund: bigint;
    hash: Hex;
  }> {
    const [topic0, topic1] = encodeEventTopics({
      abi: roundBookAbi,
      eventName: "EntryFilled",
      args: { request: requestId },
    });
    const now = Date.now();
    for (let attempt = 0; attempt < 30; attempt++) {
      const logs = await this.logs(
        this.book,
        now - 5 * 60 * S,
        Date.now() + 60 * S,
        `&topic0=${topic0}&topic1=${topic1}`,
      );
      const filled = logs.find((log) => log.event.eventName === "EntryFilled");
      if (filled) {
        const args = filled.event.args as {
          position: bigint;
          price: bigint;
          payout: bigint;
          cost: bigint;
          refund: bigint;
        };
        return { ...args, hash: filled.hash };
      }
      await sleep(2 * POLL_MS);
    }
    throw new Error(`No EntryFilled for request ${requestId} on the mirror`);
  }

  // ───────────────────────────── outcomes ─────────────────────────────

  async position(
    id: bigint,
  ): Promise<{ status: (typeof POSITION_STATUS)[number]; round: number; up: boolean }> {
    const p = (await this.read(this.book, roundBookAbi, "positions", [id])) as {
      status: number;
      round: number;
      up: boolean;
    };
    return { status: POSITION_STATUS[p.status] ?? "none", round: p.round, up: p.up };
  }

  /**
   * Waits until every position is resolved: a win paid (or claimable), a loss in a settled round, a refund. A loser
   * stays `open` on chain (nothing is owed), so its round's result decides it.
   */
  async untilResolved(
    held: readonly Held[],
    deadlineMs: number,
  ): Promise<Map<bigint, "won" | "lost" | "refunded" | "claimable" | "sold">> {
    const done = new Map<bigint, "won" | "lost" | "refunded" | "claimable" | "sold">();
    for (;;) {
      for (const h of held) {
        if (done.has(h.positionId)) continue;
        const p = await this.position(h.positionId);
        if (p.status === "paid") done.set(h.positionId, "won");
        else if (p.status === "refunded") done.set(h.positionId, "refunded");
        else if (p.status === "claimable") done.set(h.positionId, "claimable");
        else if (p.status === "sold") done.set(h.positionId, "sold");
        else {
          const r = await this.round(p.round);
          if (r.status === "settled" && r.upWon !== p.up) done.set(h.positionId, "lost");
        }
      }
      if (done.size === held.length) return done;
      if (Date.now() > deadlineMs) {
        const open = held.filter((h) => !done.has(h.positionId)).map((h) => h.positionId);
        throw new Error(`Positions ${open.join(", ")} not resolved by ${utc(deadlineMs)}`);
      }
      await sleep(POLL_MS * 3);
    }
  }

  // ───────────────────────────── the ledger ─────────────────────────────

  /** Every event the market's contracts emitted in a window, decoded, with each transaction's sender. */
  async logs(address: Hex, fromMs: number, toMs: number, filter = ""): Promise<MarketLog[]> {
    const out: MarketLog[] = [];
    let path: string | null =
      `/contracts/${address}/results/logs?timestamp=gte:${seconds(fromMs)}&timestamp=lte:${seconds(toMs)}` +
      `&order=asc&limit=100${filter}`;
    while (path) {
      const page: z.infer<typeof logsSchema> | null = await mirrorGet(this.network, path, logsSchema);
      if (!page) break;
      for (const log of page.logs) {
        const abi = this.abis.get(log.address.toLowerCase());
        if (!abi) continue;
        try {
          const event = decodeEventLog({ abi, data: log.data as Hex, topics: log.topics as [Hex, ...Hex[]] });
          out.push({ hash: log.transaction_hash as Hex, timestamp: log.timestamp, event });
        } catch {
          // An event from a library or another ABI: not part of the market's ledger.
        }
      }
      path = page.links.next ? page.links.next.replace(/^\/api\/v1/, "") : null;
    }
    return out;
  }

  /** Who sent a transaction (the EVM `from`), from the mirror. */
  async senderOf(hash: Hex): Promise<string | null> {
    const result = await mirrorGet(this.network, `/contracts/results/${hash}`, resultSchema);
    return result?.from.toLowerCase() ?? null;
  }
}

export interface MarketLog {
  hash: Hex;
  timestamp: string;
  event: { eventName?: string; args?: unknown };
}

const seconds = (ms: number) => (ms / S).toFixed(3);

const logsSchema = z.object({
  logs: z.array(
    z.object({
      address: z.string(),
      data: z.string(),
      topics: z.array(z.string()),
      transaction_hash: z.string(),
      timestamp: z.string(),
    }),
  ),
  links: z.object({ next: z.string().nullable() }),
});

const resultSchema = z.object({ from: z.string() });
