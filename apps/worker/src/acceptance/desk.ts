/**
 * A trader's desk for the acceptance runs: one plain testnet account (`create-role --role trader`) trading the
 * deployed market the way the app will, through the same contracts and the same quote math (`quote.liveAsk`).
 * Reads go to the relay and the mirror node, never to the worker's database, so a run checks the chain itself.
 */
import {
  ASSETS,
  type Asset,
  agentPolicyAbi,
  currentDeployment,
  type EntityId,
  entityIdToEvmAddress,
  houseVaultAbi,
  MARKET,
  NETWORK_CONFIG,
  type Network,
  PRICE_RULES,
  priceGateAbi,
  quote,
  roundBookAbi,
  SUPRA_PAIRS,
} from "@kakehiki/core";
import {
  type Call,
  EvmSigner,
  explainRevert,
  fetchSupraProof,
  minedRevert,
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
  encodeFunctionData,
  erc20Abi,
  type Hex,
  parseEventLogs,
} from "viem";
import { z } from "zod";
import { ProofStore } from "../prices/proof-store";

const WAD = 10n ** 18n;
const POLL_MS = 1_000;
/** How often the desk's recorder reads Supra while a request may need filling: twice per observation step. */
const TAPE_EVERY_MS = 500;
export const S = 1_000;
/** How long, and how often, a call refused as "not yet" is asked again (`send`'s `notYet`). */
const NOT_YET_WAIT_MS = 60 * S;
const NOT_YET_RETRY_MS = 3 * S;
/** What the desk approves the vault for: far above any run's stakes, so one approval lasts. */
const APPROVE_USDC = 1_000_000_000n;
/** The relay's passing faults on a read, as opposed to the contract's own revert. */
const RELAY_FAULT =
  /FAIL_INVALID|BUSY|timed? ?out|fetch failed|HTTP request failed|status: 5\d\d|429|ECONNRESET/i;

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
  /**
   * Every Supra proof read since the first live request, as the app keeps them for "Fill it myself" (D37). Supra
   * serves only its latest proof, and a request's consensus second is known only once the mirror has it, seconds
   * after its fill window [t + 1 s, t + 3 s) has passed: a proof from that window has to be recorded as it goes by.
   */
  private readonly tape = new ProofStore();
  private taping: NodeJS.Timeout | null = null;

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
      [this.contracts.AgentPolicy, agentPolicyAbi],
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

  /**
   * A view call through the relay. The relay sometimes answers a good read with `FAIL_INVALID`, a timeout or a
   * 5xx; those are asked again (four times, a second apart). A contract's own error is not.
   */
  private async read<A extends Abi>(
    address: Hex,
    abi: A,
    functionName: string,
    args: readonly unknown[] = [],
  ) {
    for (let attempt = 1; ; attempt++) {
      try {
        return (await publicClient(this.network).readContract({
          address,
          abi,
          functionName,
          args,
        } as never)) as unknown;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (attempt >= 4 || !RELAY_FAULT.test(message)) throw error;
        await sleep(S);
      }
    }
  }

  /**
   * Sends a call as the trader; a refusal or a revert stops the run with the contract's own error. A refusal named
   * in `notYet` is asked again for up to a minute: the relay estimates on the mirror node's latest block, which can
   * trail consensus by 10 s or more, so a call the chain would take can still look early there (the keeper does the
   * same with these errors).
   */
  async send<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">>(
    action: string,
    call: Call<A, F>,
    notYet: readonly string[] = [],
  ): Promise<SendResult & { kind: "mined" }> {
    const until = Date.now() + NOT_YET_WAIT_MS;
    let result = await this.signer.send(call, PRIORITY.admin);
    while (result.kind === "refused" && notYet.includes(result.error) && Date.now() < until) {
      await sleep(NOT_YET_RETRY_MS);
      result = await this.signer.send(call, PRIORITY.admin);
    }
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
    if (!result.success) {
      const why = await minedRevert(this.network, result.hash).catch(() => null);
      const named = why ? ` ${why.error}${why.args?.length ? `(${why.args.join(", ")})` : ""}` : "";
      throw new Error(`${action} reverted on chain:${named} · ${result.hash}`);
    }
    return result;
  }

  /**
   * What the contract says to a call from `from` (the trader by default) without sending it: null if it would
   * succeed, else its error by name. How a run shows a refusal without paying for a reverted transaction.
   */
  async simulate<A extends Abi, F extends ContractFunctionName<A, "nonpayable" | "payable">>(
    call: Call<A, F>,
    from: Hex = this.address,
  ): Promise<string | null> {
    const data = encodeFunctionData({
      abi: call.abi,
      functionName: call.functionName,
      args: call.args,
    } as never);
    try {
      await publicClient(this.network).estimateGas({ account: from, to: call.address, data });
      return null;
    } catch (error) {
      return (await explainRevert(this.network, error, call.abi, { from, to: call.address, data })).error;
    }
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
  /**
   * Approves the vault once the allowance left can't cover `needed`. Each pull lowers the allowance and an approval
   * costs ≈ 727k gas, so it approves a large amount (the trader's whole test balance is far less) and rarely again.
   */
  async allowVault(needed: bigint): Promise<void> {
    const allowed = (await this.read(this.usdc, erc20Abi, "allowance", [this.address, this.vault])) as bigint;
    if (allowed >= needed) return;
    await this.send(`approve the vault for ${dollars(APPROVE_USDC)} USDC`, {
      address: this.usdc,
      abi: erc20Abi,
      functionName: "approve",
      args: [this.vault, APPROVE_USDC],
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
    const { price, spot, strike, tauS } = await this.live(asset, cadence, startTs, up);
    return { price, spot, strike, tauS };
  }

  private async live(
    asset: Asset,
    cadence: number,
    startTs: number,
    up: boolean,
  ): Promise<{ price: number; fairUp: number; spread: number; spot: number; strike: number; tauS: number }> {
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
    const priced = quote.liveAsk({
      up,
      spot,
      strike: opening.usd,
      halfStep: share(halfStep),
      sigma: Number(sigmaBps) / 10_000,
      tauSeconds: tauS,
      spread: share(spread),
      skew: quote.bookSkew(book ?? empty, up, dollars(limits.perSide), share(maxSkew)),
    });
    return { ...priced, spot, strike: opening.usd, tauS };
  }

  /**
   * Asks for a live entry at the quote plus `slack` (the app sends its held price plus `MARKET.heldPriceSlack`),
   * waits for anyone to fill or refuse it, and returns how it ended with the fill's details from the mirror.
   */
  async enterLive(
    asset: Asset,
    cadence: number,
    startTs: number,
    up: boolean,
    stake: bigint,
    slack: number = MARKET.heldPriceSlack,
  ): Promise<{
    requestId: bigint;
    status: (typeof REQUEST_STATUS)[number];
    held: Held | null;
    quoted: number;
  }> {
    const { price: quoted } = await this.liveQuote(asset, cadence, startTs, up);
    const maxPrice = Math.min(quoted + slack, MARKET.ceilingPrice);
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
    this.record();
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
      // "none" is a request the relay's view (the mirror) hasn't caught up with yet: keep waiting.
      if (status !== "pending" && status !== "none") return status;
      if (Date.now() > until) return status;
      await sleep(POLL_MS);
    }
  }

  /** A live request as RoundBook keeps it: the stake it escrowed and the payout it reserved when it landed (D34). */
  async request(requestId: bigint): Promise<{ stake: bigint; maxPayout: bigint }> {
    const r = (await this.read(this.book, roundBookAbi, "requests", [requestId])) as {
      stake: bigint;
      maxPayout: bigint;
    };
    return { stake: BigInt(r.stake), maxPayout: BigInt(r.maxPayout) };
  }

  /**
   * The transaction that ended a live request with `eventName` (whoever sent it), from the mirror, and what the vault
   * paid the trader in that same transaction: the refund, read apart from anything else arriving in the wallet.
   */
  async endedBy(
    requestId: bigint,
    eventName: "NotFilled" | "RequestExpired",
    sell = false,
  ): Promise<{ hash: Hex; paid: bigint }> {
    const [topic0, topic1] = encodeEventTopics({
      abi: roundBookAbi,
      eventName,
      args: { request: requestId },
    } as never);
    const now = Date.now();
    for (let attempt = 0; attempt < 30; attempt++) {
      const logs = await this.logs(
        this.book,
        now - 5 * 60 * S,
        Date.now() + 60 * S,
        `&topic0=${topic0}&topic1=${topic1}`,
      );
      // Entries and sell-backs number their requests apart, so the same id can end once each way.
      const ended = logs.find(
        (log) => log.event.eventName === eventName && (log.event.args as { sell: boolean }).sell === sell,
      );
      if (ended) return { hash: ended.hash, paid: await this.paidIn(ended.hash) };
      await sleep(2 * POLL_MS);
    }
    throw new Error(`No ${eventName} for request ${requestId} on the mirror`);
  }

  /** What the vault paid the trader in one transaction (its `Payment` events to the trader). */
  async paidIn(hash: Hex): Promise<bigint> {
    const receipt = await publicClient(this.network).getTransactionReceipt({ hash });
    return parseEventLogs({ abi: houseVaultAbi, logs: receipt.logs, eventName: "Payment" })
      .filter((p) => p.args.to.toLowerCase() === this.address.toLowerCase())
      .reduce((sum, p) => sum + p.args.amount, 0n);
  }

  /** The `EntryFilled` of a request, from the mirror (the filler is whoever sent it). */
  async fillOf(requestId: bigint): Promise<{
    position: bigint;
    price: bigint;
    payout: bigint;
    cost: bigint;
    refund: bigint;
    hash: Hex;
    /** Consensus time, `seconds.nanos`. */
    timestamp: string;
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
        return { ...args, hash: filled.hash, timestamp: filled.timestamp };
      }
      await sleep(2 * POLL_MS);
    }
    throw new Error(`No EntryFilled for request ${requestId} on the mirror`);
  }

  // ───────────────────────────── on its own, with no keeper ─────────────────────────────

  /**
   * A Supra proof whose observation of `asset` lies in [fromMs, untilMs): what `recordPrice` needs for a boundary
   * (its first 5 s) and a fill needs for a request (1–3 s after it). Fetched from Supra's REST as the window opens.
   */
  async proofIn(asset: Asset, fromMs: number, untilMs: number): Promise<{ proof: Hex; observedMs: number }> {
    const taped = this.tape.first(SUPRA_PAIRS[asset], fromMs, untilMs);
    if (taped) return { proof: taped.proofBytes, observedMs: taped.observation.timestampMs };
    await sleep(fromMs + 100 - Date.now());
    for (;;) {
      const fetched = await fetchSupraProof(this.network, [SUPRA_PAIRS[asset]]);
      const o = fetched.observations.find((x) => x.pair === SUPRA_PAIRS[asset]);
      if (o && o.timestampMs >= fromMs && o.timestampMs < untilMs) {
        return { proof: fetched.proofBytes, observedMs: o.timestampMs };
      }
      if (Date.now() > untilMs + 2 * S) {
        throw new Error(`Supra gave no ${asset} observation in [${utc(fromMs)}, ${utc(untilMs)})`);
      }
      await sleep(200);
    }
  }

  /** Starts reading every pair's proof into the tape, once; the timer never keeps the process alive. */
  private record(): void {
    if (this.taping) return;
    const pairs = ASSETS.map((asset) => SUPRA_PAIRS[asset]);
    const read = () =>
      fetchSupraProof(this.network, pairs).then(
        (proof) => this.tape.add(proof),
        () => {},
      );
    void read();
    this.taping = setInterval(read, TAPE_EVERY_MS);
    this.taping.unref();
  }

  /** Records `asset`'s price at a boundary from the first observation in its window, as anyone may (D21). */
  async recordPrice(asset: Asset, boundaryTs: number): Promise<{ hash: Hex; observedMs: number }> {
    const { proof, observedMs } = await this.proofIn(
      asset,
      boundaryTs * S,
      boundaryTs * S + PRICE_RULES.windowMs + 1,
    );
    const result = await this.send(`record ${asset} at ${utc(boundaryTs * S)}`, {
      address: this.gate,
      abi: priceGateAbi,
      functionName: "recordPrice",
      args: [BigInt(boundaryTs), proof],
    });
    return { hash: result.hash, observedMs };
  }

  /** Fills the trader's own live request with an observation from its window, as anyone may (D37). */
  async fillOwn(
    requestId: bigint,
    asset: Asset,
  ): Promise<{
    hash: Hex;
    filled: { position: bigint; price: bigint; payout: bigint; cost: bigint; refund: bigint } | null;
  }> {
    const t = await this.requestedAt(requestId);
    const { proof } = await this.proofIn(asset, (t + MARKET.fillFromS) * S, (t + MARKET.fillUntilS) * S);
    const result = await this.send(`fill own request #${requestId}`, {
      address: this.book,
      abi: roundBookAbi,
      functionName: "fill",
      args: [requestId, proof],
    });
    const [filled] = parseEventLogs({
      abi: roundBookAbi,
      logs: result.receipt.logs,
      eventName: "EntryFilled",
    });
    return { hash: result.hash, filled: filled ? filled.args : null };
  }

  /** Expires a request nobody filled, once its 20 s are over, as anyone may: the stake comes back in full. */
  async expire(requestId: bigint): Promise<Hex> {
    const t = await this.requestedAt(requestId);
    await sleep((t + MARKET.requestTtlS + 2) * S - Date.now());
    const result = await this.send(
      `expire request #${requestId}`,
      { address: this.book, abi: roundBookAbi, functionName: "expire", args: [requestId] },
      ["RequestStillLive"],
    );
    return result.hash;
  }

  /** Collects what positions are owed (a win, or a voided round's refund), finishing their rounds first. */
  async collect(positionIds: readonly bigint[], label = "collect"): Promise<Hex> {
    const result = await this.send(
      `${label} #${positionIds.join(", #")}`,
      { address: this.book, abi: roundBookAbi, functionName: "collect", args: [[...positionIds]] },
      ["RoundNotOver"],
    );
    return result.hash;
  }

  private async requestedAt(requestId: bigint): Promise<number> {
    const q = (await this.read(this.book, roundBookAbi, "requests", [requestId])) as { createdAt: number };
    return Number(q.createdAt);
  }

  // ───────────────────────────── sell back ─────────────────────────────

  /** What the House pays now to buy a position back: fair for its side minus the lag-widened spread (D35). */
  async sellQuote(held: Held): Promise<{ price: number; proceeds: number }> {
    const { fairUp, spread } = await this.live(held.asset, held.cadence, held.startTs, held.up);
    const price = quote.bid(held.up ? fairUp : 1 - fairUp, spread, MARKET.ceilingPrice);
    return { price, proceeds: price * dollars(held.payout) };
  }

  /**
   * Asks the House to buy a position back at its quote minus `slack` per share at worst (the app's minimum, D53),
   * and waits for the fill or refusal.
   */
  async sellBack(
    held: Held,
    slack: number = MARKET.heldPriceSlack,
  ): Promise<{
    sellId: bigint;
    status: (typeof REQUEST_STATUS)[number];
    quoted: { price: number; proceeds: number };
    minProceeds: bigint;
    proceeds: bigint;
    hash: Hex | null;
  }> {
    const quoted = await this.sellQuote(held);
    const minProceeds = (held.payout * wadOf(Math.max(quoted.price - slack, 0))) / 10n ** 18n;
    const result = await this.send(`sell back position #${held.positionId} for ≥ ${dollars(minProceeds)}`, {
      address: this.book,
      abi: roundBookAbi,
      functionName: "requestSellBack",
      args: [held.positionId, minProceeds],
    });
    const [requested] = parseEventLogs({
      abi: roundBookAbi,
      logs: result.receipt.logs,
      eventName: "SellBackRequested",
    });
    if (!requested) throw new Error(`requestSellBack ${result.hash} emitted no SellBackRequested`);
    const sellId = requested.args.request;
    const until = Date.now() + (MARKET.requestTtlS + 30) * S;
    let status: (typeof REQUEST_STATUS)[number] = "pending";
    while (status === "pending" && Date.now() < until) {
      await sleep(POLL_MS);
      const s = (await this.read(this.book, roundBookAbi, "sells", [sellId])) as { status: number };
      status = REQUEST_STATUS[s.status] ?? "none";
    }
    if (status !== "filled") return { sellId, status, quoted, minProceeds, proceeds: 0n, hash: null };
    const [topic0, topic1] = encodeEventTopics({
      abi: roundBookAbi,
      eventName: "SoldBack",
      args: { request: sellId },
    });
    for (let attempt = 0; attempt < 30; attempt++) {
      const logs = await this.logs(
        this.book,
        Date.now() - 5 * 60 * S,
        Date.now() + 60 * S,
        `&topic0=${topic0}&topic1=${topic1}`,
      );
      const sold = logs.find((log) => log.event.eventName === "SoldBack");
      if (sold)
        return {
          sellId,
          status,
          quoted,
          minProceeds,
          proceeds: (sold.event.args as { proceeds: bigint }).proceeds,
          hash: sold.hash,
        };
      await sleep(2 * POLL_MS);
    }
    throw new Error(`No SoldBack for sell-back #${sellId} on the mirror`);
  }

  // ───────────────────────────── the vault ─────────────────────────────

  /** The vault's books and the USDC it really holds; solvent when cash covers everything locked. */
  async vaultBooks(): Promise<{
    cash: bigint;
    reserved: bigint;
    owed: bigint;
    escrowed: bigint;
    nav: bigint;
    held: bigint;
    solvent: boolean;
  }> {
    const [cash, reserved, owed, escrowed, nav, held] = (await Promise.all([
      this.read(this.vault, houseVaultAbi, "cash"),
      this.read(this.vault, houseVaultAbi, "reserved"),
      this.read(this.vault, houseVaultAbi, "owed"),
      this.read(this.vault, houseVaultAbi, "escrowed"),
      this.read(this.vault, houseVaultAbi, "nav"),
      this.read(this.usdc, erc20Abi, "balanceOf", [this.vault]),
    ])) as bigint[] as [bigint, bigint, bigint, bigint, bigint, bigint];
    return {
      cash,
      reserved,
      owed,
      escrowed,
      nav,
      held,
      solvent: cash >= reserved + owed + escrowed && held >= cash,
    };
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

  /** The trader's next-lane positions entered since `fromMs`, rebuilt from the book's events (to resume a run). */
  async nextLaneSince(fromMs: number): Promise<Held[]> {
    const logs = await this.logs(this.book, fromMs, Date.now());
    const opened = new Map<number, { asset: Asset; cadence: number; startTs: number }>();
    for (const log of logs) {
      if (log.event.eventName !== "RoundOpened") continue;
      const a = log.event.args as { round: number; asset: number; cadence: bigint; startTs: bigint };
      opened.set(a.round, {
        asset: ASSETS[a.asset] as Asset,
        cadence: Number(a.cadence),
        startTs: Number(a.startTs),
      });
    }
    const held: Held[] = [];
    for (const log of logs) {
      if (log.event.eventName !== "Entered") continue;
      const a = log.event.args as {
        position: bigint;
        round: number;
        owner: Hex;
        up: boolean;
        stake: bigint;
        payout: bigint;
        price: bigint;
      };
      const round = opened.get(a.round);
      if (!round || a.owner.toLowerCase() !== this.address.toLowerCase()) continue;
      held.push({
        positionId: a.position,
        ...round,
        lane: "next",
        up: a.up,
        stake: a.stake,
        payout: a.payout,
        price: a.price,
        entryHash: log.hash,
      });
    }
    return held;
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
