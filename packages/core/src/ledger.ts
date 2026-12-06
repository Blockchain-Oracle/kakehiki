import type { Asset } from "./assets";
import type { EntityId } from "./ids";
import type { Cadence } from "./market";
import { canonicalJson, type LedgerFields, sha256 } from "./records";

/**
 * The House's books for one UTC day (A8, R50–R52, R55, R58), built from what the indexer and the mirror node already
 * hold, the same way on the House page and in the worker that posts each finished day to the House agent's topic.
 *
 * Two accounts keep them. The vault (`HouseVault`) takes the other side of every call: a call that loses leaves its
 * stake, one that wins takes its payout. The House agent (its own Hedera account) runs the rounds: it earns a fee from
 * the vault for each round it settles and pays the network for every record, settlement, swap and backstop it sends.
 * Every call names its counterparty as funded by us (our own accounts, the test accounts our server makes and any wallet
 * it sent test funds to) or from outside, since only outside money is revenue (R52).
 */

export type Funding = "ours" | "outside";

/** One call whose round finished that day, as the indexer has it (`ledgerCalls` in `@kakehiki/db`). */
export interface LedgerCallIn {
  positionId: number;
  owner: string;
  agent: string | null;
  asset: Asset;
  cadence: Cadence;
  side: "up" | "down";
  startMs: number;
  status: string;
  stake: string;
  payout: string;
  proceeds: string | null;
  roundStatus: "open" | "settled" | "voided";
  upWon: boolean | null;
  enteredTx: string;
  finishedTx: string | null;
  finishedAtMs: number;
}

export type CallEnd = "lost" | "won" | "sold" | "refunded";

export interface LedgerCallRow {
  positionId: number;
  owner: string;
  funding: Funding;
  asset: Asset;
  cadence: Cadence;
  side: "up" | "down";
  startMs: number;
  stake: string;
  end: CallEnd;
  /** What the call left the vault, USDC base units, signed: + a lost stake, − winnings beyond the stake. */
  house: string;
  enteredTx: string;
  finishedTx: string | null;
  finishedAtMs: number;
}

/** How a finished call ended, or null while its round has no result (the row waits for the next read). */
export function callEnd(call: LedgerCallIn): CallEnd | null {
  // A call sold back before its round was voided keeps its sale: the void refunds only calls still open.
  if (call.status === "sold") return "sold";
  if (call.roundStatus === "voided" || call.status === "refunded") return "refunded";
  if (call.status === "lost") return "lost";
  if (call.status === "paid" || call.status === "claimable") return "won";
  if (call.roundStatus === "settled" && call.upWon !== null)
    return (call.side === "up") === call.upWon ? "won" : "lost";
  return null;
}

/** What a finished call left the House vault, base units, signed. */
export function houseResult(call: LedgerCallIn, end: CallEnd): bigint {
  const stake = BigInt(call.stake);
  if (end === "lost") return stake;
  if (end === "won") return stake - BigInt(call.payout);
  if (end === "sold") return stake - BigInt(call.proceeds ?? "0");
  return BigInt(0);
}

/** What the House agent's own account spent HBAR on, by what it sent. */
export type CostKind =
  | "records"
  | "prices"
  | "rounds"
  | "vault"
  | "swaps"
  | "approvals"
  | "backstops"
  | "transfers"
  | "other";

export const COST_KINDS: readonly CostKind[] = [
  "records",
  "prices",
  "rounds",
  "vault",
  "swaps",
  "approvals",
  "backstops",
  "transfers",
  "other",
];

/**
 * One transaction on the House agent's account, as the mirror node lists it. `hbar` is the account's own net change in
 * tinybars and `fee` the part of the network's fee it paid: all of it when it paid, its gas when it signed an EVM
 * transaction a relay sent (the relay covers only what the gas price falls short of), nothing when someone else's
 * transaction moved HBAR to it.
 */
export interface AgentTx {
  id: string;
  atMs: number;
  /** HAPI name: CONSENSUSSUBMITMESSAGE, ETHEREUMTRANSACTION, CONTRACTCALL, CRYPTOTRANSFER, SCHEDULECREATE… */
  name: string;
  /** The topic, contract, token or schedule it acted on. */
  entityId: EntityId | null;
  hbar: bigint;
  fee: bigint;
  /** The account's USDC change (base units) in this record; a contract's token transfer is a child record of its own. */
  usdc: bigint;
  /** The other side of the House's HBAR: the account that gave the most, or took the most (fee accounts aside). */
  counterparty: EntityId | null;
  ok: boolean;
}

/** The ids a cost is sorted by: the House's topic, every deployment's contracts, the swap routers and the tokens. */
export interface CostMap {
  topic: EntityId | null;
  priceGates: readonly EntityId[];
  roundBooks: readonly EntityId[];
  vaults: readonly EntityId[];
  swaps: readonly EntityId[];
  tokens: readonly EntityId[];
}

export function costKindOf(tx: AgentTx, map: CostMap): CostKind {
  if (tx.name === "CONSENSUSSUBMITMESSAGE") return "records";
  if (tx.name === "SCHEDULECREATE") return "backstops";
  if (tx.name === "CRYPTOTRANSFER") return "transfers";
  const id = tx.entityId;
  if (id !== null) {
    if (map.priceGates.includes(id)) return "prices";
    if (map.roundBooks.includes(id)) return "rounds";
    if (map.vaults.includes(id)) return "vault";
    if (map.swaps.includes(id)) return "swaps";
    if (map.tokens.includes(id)) return "approvals";
  }
  return "other";
}

/** HBAR that left the House besides fees: a swap into USDC, or a payment it made (its thinking, for one). */
export interface LedgerSent {
  to: EntityId | null;
  kind: CostKind;
  tinybar: string;
  /** USDC (base units, signed) the same transaction moved on the House's account: what a sale brought in. */
  usdc: string;
  usd: number;
  tx: string;
  atMs: number;
}

export interface LedgerCost {
  kind: CostKind;
  count: number;
  tinybar: string;
  usd: number;
  /** The mirror's names for its transactions, most frequent first: what an "other" kind was. */
  names: string[];
}

/** One transaction's fee, for the list under its kind: the mirror's name for it says what an "other" one was. */
export interface LedgerCostTx {
  kind: CostKind;
  name: string;
  tinybar: string;
  tx: string;
  atMs: number;
}

/** One swap of the House's USDC for HBAR. */
export interface LedgerBuy {
  tinybar: string;
  /** USDC (base units, signed) the swap moved on the House's account: what it spent, negative. */
  usdc: string;
  tx: string;
  atMs: number;
}

export interface LedgerTopUp {
  from: EntityId | null;
  funding: Funding;
  tinybar: string;
  usd: number;
  tx: string;
  atMs: number;
}

export interface LedgerFee {
  fee: string;
  tx: string;
  atMs: number;
}

/** The House agent's thinking that day: what it decided, how many of those used a model, and their measured cost. */
export interface LedgerThinking {
  decisions: number;
  withModel: number;
  usd: number;
  /** The on-chain transfer that paid the day's cost back, once sent; none is owed while the cost is zero. */
  paymentTx: string | null;
}

export interface LedgerDay {
  day: string;
  fromMs: number;
  toMs: number;
  /** Whether the day has ended (and the mirror has caught up): its numbers no longer change. */
  final: boolean;
  calls: LedgerCallRow[];
  revenue: { ours: string; outside: string; total: string };
  fees: { total: string; rows: LedgerFee[] };
  costs: { kinds: LedgerCost[]; tinybar: string; usd: number };
  /** Each fee the House agent paid, newest first: hundreds a day, so the page asks for one kind's at a time. */
  costTxs: LedgerCostTx[];
  /** HBAR the House bought with its own USDC through swaps (its float refilled from its earnings, not a top-up). */
  bought: { count: number; tinybar: string; usd: number; rows: LedgerBuy[] };
  sent: LedgerSent[];
  topUps: LedgerTopUp[];
  thinking: LedgerThinking;
  /** Revenue from calls less the House agent's costs, in dollars (the vault's fee to the agent nets out). */
  netUsd: number;
}

export const USDC_UNITS = 1_000_000;
export const TINYBARS = 100_000_000;
const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

/** The first day the House kept books: the ledger, the page and the topic go back no further. */
export const LEDGER_FIRST_DAY = "2026-12-01";
/** After midnight, how long until the indexer and the mirror node hold the whole day and its numbers stop moving. */
export const LEDGER_SETTLE_MS = 10 * 60_000;
/** How often the House agent looks for a finished day to post to its topic. */
export const LEDGER_POST_EVERY_MS = 5 * 60_000;

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const dayStartMs = (day: string) => Date.parse(`${day}T00:00:00.000Z`);
/** Whole hours, at least 1, until the next UTC day starts: when a daily limit comes back. */
export const hoursToNextUtcDay = (ms: number) =>
  Math.max(1, Math.ceil((dayStartMs(utcDay(ms)) + DAY_MS - ms) / HOUR_MS));
/** The hour an exchange rate is read for. */
export const hourOf = (ms: number) => Math.floor(ms / HOUR_MS) * HOUR_MS;

export function buildLedgerDay(input: {
  day: string;
  nowMs: number;
  /** How long after midnight the mirror node is trusted to hold the whole day. */
  settleMs: number;
  calls: readonly LedgerCallIn[];
  /** Lower-case EVM addresses (aliases and long-zero) of every account we fund. */
  ours: ReadonlySet<string>;
  ourIds: ReadonlySet<EntityId>;
  fees: readonly LedgerFee[];
  txs: readonly AgentTx[];
  costMap: CostMap;
  /** Dollars per HBAR at each hour that has a transaction. */
  usdPerHbar: (hourMs: number) => number;
  thinking: LedgerThinking;
}): LedgerDay {
  const fromMs = dayStartMs(input.day);
  const toMs = fromMs + DAY_MS;
  const calls: LedgerCallRow[] = [];
  let ours = BigInt(0);
  let outside = BigInt(0);
  for (const call of input.calls) {
    const end = callEnd(call);
    if (end === null) continue;
    const house = houseResult(call, end);
    const funding: Funding = input.ours.has(call.owner.toLowerCase()) ? "ours" : "outside";
    if (funding === "ours") ours += house;
    else outside += house;
    calls.push({
      positionId: call.positionId,
      owner: call.owner,
      funding,
      asset: call.asset,
      cadence: call.cadence,
      side: call.side,
      startMs: call.startMs,
      stake: call.stake,
      end,
      house: house.toString(),
      enteredTx: call.enteredTx,
      finishedTx: call.finishedTx,
      finishedAtMs: call.finishedAtMs,
    });
  }

  const zero = BigInt(0);
  const kinds = new Map<
    CostKind,
    { count: number; tinybar: bigint; usd: number; names: Map<string, number> }
  >();
  const topUps: LedgerTopUp[] = [];
  const sent: LedgerSent[] = [];
  const costTxs: LedgerCostTx[] = [];
  const bought = { count: 0, tinybar: zero, usd: 0, rows: [] as LedgerBuy[] };
  let spent = zero;
  let spentUsd = 0;
  // A swap's USDC moves in a child record under the same transaction id: count it with the swap.
  const usdcOf = new Map<string, bigint>();
  for (const tx of input.txs) usdcOf.set(tx.id, (usdcOf.get(tx.id) ?? zero) + tx.usdc);
  for (const tx of input.txs) {
    const usd = (tinybar: bigint) => (Number(tinybar) / TINYBARS) * input.usdPerHbar(hourOf(tx.atMs));
    const kind = costKindOf(tx, input.costMap);
    const swap = tx.entityId !== null && input.costMap.swaps.includes(tx.entityId);
    // HBAR that moved besides the House's fee: a swap's proceeds, a top-up, or a payment it sent.
    const moved = tx.hbar + tx.fee;
    // HBAR only network accounts took (a paid query's payment to its node) is a fee too, not HBAR sent to anyone.
    const toNetwork = moved < zero && tx.counterparty === null;
    const fee = toNetwork ? tx.fee - moved : tx.fee;
    const flow = toNetwork ? zero : moved;
    if (fee > zero) {
      const sum = kinds.get(kind) ?? { count: 0, tinybar: zero, usd: 0, names: new Map() };
      sum.count += 1;
      sum.tinybar += fee;
      sum.usd += usd(fee);
      sum.names.set(tx.name, (sum.names.get(tx.name) ?? 0) + 1);
      kinds.set(kind, sum);
      costTxs.push({ kind, name: tx.name, tinybar: fee.toString(), tx: tx.id, atMs: tx.atMs });
      spent += fee;
      spentUsd += usd(fee);
    }
    if (flow > zero && swap) {
      bought.count += 1;
      bought.tinybar += flow;
      bought.usd += usd(flow);
      bought.rows.push({
        tinybar: flow.toString(),
        usdc: (usdcOf.get(tx.id) ?? zero).toString(),
        tx: tx.id,
        atMs: tx.atMs,
      });
    } else if (flow > zero) {
      topUps.push({
        from: tx.counterparty,
        funding: tx.counterparty !== null && input.ourIds.has(tx.counterparty) ? "ours" : "outside",
        tinybar: flow.toString(),
        usd: usd(flow),
        tx: tx.id,
        atMs: tx.atMs,
      });
    } else if (flow < zero) {
      sent.push({
        to: tx.counterparty,
        kind,
        tinybar: (-flow).toString(),
        usdc: (usdcOf.get(tx.id) ?? zero).toString(),
        usd: usd(-flow),
        tx: tx.id,
        atMs: tx.atMs,
      });
    }
  }
  const fees = input.fees.reduce((sum, f) => sum + BigInt(f.fee), BigInt(0));
  const revenue = ours + outside;
  const costUsd = spentUsd + input.thinking.usd;
  return {
    day: input.day,
    fromMs,
    toMs,
    final: input.nowMs >= toMs + input.settleMs,
    calls,
    revenue: { ours: ours.toString(), outside: outside.toString(), total: revenue.toString() },
    fees: { total: fees.toString(), rows: [...input.fees] },
    costs: {
      kinds: COST_KINDS.filter((k) => kinds.has(k)).map((kind) => {
        const s = kinds.get(kind) as NonNullable<ReturnType<typeof kinds.get>>;
        const names = [...s.names].sort((a, b) => b[1] - a[1]).map(([name]) => name);
        return { kind, count: s.count, tinybar: s.tinybar.toString(), usd: s.usd, names };
      }),
      tinybar: spent.toString(),
      usd: costUsd,
    },
    costTxs: costTxs.sort((a, b) => b.atMs - a.atMs),
    bought: {
      count: bought.count,
      tinybar: bought.tinybar.toString(),
      usd: bought.usd,
      rows: bought.rows.sort((a, b) => b.atMs - a.atMs),
    },
    sent,
    topUps,
    thinking: input.thinking,
    netUsd: Number(revenue) / USDC_UNITS - costUsd,
  };
}

/** A ledger day's call rows in a fixed form: the hash the day's HCS record carries, so the table can be checked. */
export function ledgerRows(day: LedgerDay): unknown[] {
  return day.calls.map((c) => [c.positionId, c.owner, c.funding, c.end, c.house, c.enteredTx]);
}

/** A finished day's record fields (R58), from the same build the page shows, so the two always agree. */
export async function ledgerFields(day: LedgerDay, agent: EntityId, ts: number): Promise<LedgerFields> {
  const sum = (rows: readonly { tinybar: string }[]) =>
    rows.reduce((t, r) => t + BigInt(r.tinybar), BigInt(0));
  return {
    agent,
    day: day.day,
    ts,
    calls: day.calls.length,
    ours: day.revenue.ours,
    outside: day.revenue.outside,
    fees: day.fees.total,
    feeCount: day.fees.rows.length,
    spent: day.costs.tinybar,
    spentUsd: day.costs.usd.toFixed(6),
    kinds: Object.fromEntries(day.costs.kinds.map((k) => [k.kind, k.tinybar])),
    bought: day.bought.tinybar,
    sent: sum(day.sent).toString(),
    toppedUp: sum(day.topUps).toString(),
    toppedUpOurs: sum(day.topUps.filter((t) => t.funding === "ours")).toString(),
    thinking: {
      decisions: day.thinking.decisions,
      model: day.thinking.withModel,
      usd: day.thinking.usd.toFixed(6),
      tx: day.thinking.paymentTx,
    },
    rows: await sha256(canonicalJson(ledgerRows(day))),
  };
}
