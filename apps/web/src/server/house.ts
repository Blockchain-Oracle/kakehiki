import {
  currentDeployment,
  type EntityId,
  NETWORK_CONFIG,
  type Network,
  OUR_ACCOUNTS,
  USDC_UNITS,
} from "@kakehiki/core";
import { type FinishedRound, finishedRounds, firstSnapshotMs, navHistory } from "@kakehiki/db";
import {
  accountCreatedMs,
  accountInfo,
  hbarAt,
  hbarExactlyAt,
  type TopicDecision,
  tokenRelationship,
  topicDecisions,
  vaultDeposits,
} from "@kakehiki/hedera";
import { NAV_RANGES, type NavRange } from "@/house/model";
import { db } from "./db";

export { NAV_RANGES, type NavRange };

const DAY_MS = 86_400_000;
const SPAN: Record<NavRange, number> = { "1D": DAY_MS, "1W": 7 * DAY_MS, All: Number.POSITIVE_INFINITY };
/** About this many points per range, whatever its length. */
const POINTS = 40;
/** Settlements per page. */
const ROUNDS_PAGE = 20;
const DECISIONS_SHOWN = 12;
/** How far back (100 records a page) the House's latest hold or resume is looked for. */
const HOLD_PAGES = 5;

export interface NavPoint {
  ms: number;
  usd: number;
}

/** The vault's NAV over a range, from its snapshots (about every 6 minutes), oldest first, in dollars. */
export async function readHouseNav(
  net: Network,
  range: NavRange,
  nowMs = Date.now(),
): Promise<{ points: NavPoint[]; bornMs: number | null }> {
  const deployment = currentDeployment(net);
  if (!deployment) return { points: [], bornMs: null };
  const bornMs = await firstSnapshotMs(db(), net, deployment.version);
  if (bornMs === null) return { points: [], bornMs: null };
  const since = Math.max(nowMs - SPAN[range], bornMs);
  const step = Math.max(Math.floor((nowMs - since) / POINTS), 60_000);
  const rows = await navHistory(db(), net, deployment.version, since, step);
  return { points: rows.map((r) => ({ ms: r.ms, usd: Number(r.nav) / USDC_UNITS })), bornMs };
}

export interface HouseAgent {
  account: EntityId;
  topic: EntityId | null;
  /** HBAR and USDC on its own account, or null when the mirror didn't answer. */
  hbar: number | null;
  usdc: number | null;
  /** Its latest decisions, newest first, as its topic holds them; null when the mirror didn't answer. */
  decisions: TopicDecision[] | null;
  /** Where the next page of its decisions starts (`/api/house/decisions?before=`), null when these are all. */
  decisionsNext: number | null;
  /** Its latest hold or resume of new risk: why it holds, when it does. */
  hold: TopicDecision | null;
}

/**
 * The House agent's decisions under a sequence number on its topic, newest first: the page after the ones the House
 * read shows, and the cursor for the one after it (null at the first decision).
 */
export async function readHouseDecisions(
  net: Network,
  before: number,
): Promise<{ decisions: TopicDecision[]; next: number | null }> {
  const topic = OUR_ACCOUNTS[net].houseTopic;
  if (!topic) return { decisions: [], next: null };
  const { decisions } = await topicDecisions(net, topic, { shown: DECISIONS_SHOWN, holdPages: 3, before });
  return { decisions, next: nextDecisions(decisions) };
}

/** Where the next page of decisions starts: under the oldest of a full page, or nowhere after a short one. */
export const nextDecisions = (decisions: readonly TopicDecision[]) =>
  decisions.length >= DECISIONS_SHOWN ? (decisions.at(-1)?.sequence ?? null) : null;

/** The House agent as the page shows it: its account, topic, balances and latest decisions from its topic. */
export async function readHouseAgent(net: Network): Promise<HouseAgent | null> {
  const ours = OUR_ACCOUNTS[net];
  if (!ours.house) return null;
  const topic = ours.houseTopic;
  const [info, usdc, record] = await Promise.all([
    accountInfo(net, ours.house).catch(() => null),
    tokenRelationship(net, ours.house, NETWORK_CONFIG[net].usdc).catch(() => null),
    topic
      ? topicDecisions(net, topic, { shown: DECISIONS_SHOWN, holdPages: HOLD_PAGES }).catch(() => null)
      : Promise.resolve(null),
  ]);
  return {
    account: ours.house,
    topic,
    hbar: info ? info.tinybars / 1e8 : null,
    usdc: usdc ? usdc.balance / USDC_UNITS : null,
    decisions: record?.decisions ?? null,
    decisionsNext: record ? nextDecisions(record.decisions) : null,
    hold: record?.hold ?? null,
  };
}

const HOUR_MS = 3_600_000;
/** The House agent's HBAR is read at these steps back from now: a day hourly, a week six-hourly, all of it daily. */
const HBAR_STEPS: Record<NavRange, { stepMs: number; count: number }> = {
  "1D": { stepMs: HOUR_MS, count: 24 },
  "1W": { stepMs: 6 * HOUR_MS, count: 28 },
  All: { stepMs: DAY_MS, count: 60 },
};
/** At most this many balance reads draw a young account's whole life. */
const MAX_HBAR_POINTS = 60;

/**
 * The steps for a range. An account younger than the range is drawn over its own life instead, at the finest step that
 * does it in 60 points: All samples a day apart, so an account a day old would be one straight line from its creation to
 * now; it takes hourly points, and shows where its HBAR went in its first hours.
 */
function hbarSteps(range: NavRange, ageMs: number | null): { stepMs: number; count: number } {
  const full = HBAR_STEPS[range];
  if (ageMs === null || ageMs > full.stepMs * (full.count - 1)) return full;
  for (const r of NAV_RANGES) {
    const { stepMs } = HBAR_STEPS[r];
    const count = Math.ceil(ageMs / stepMs) + 1;
    if (count <= MAX_HBAR_POINTS) return { stepMs, count };
  }
  return full;
}

/** A point older than this has its snapshot for good, so it is kept; newer ones are read again. */
const SETTLED_MS = 30 * 60_000;
const hbarSeen = new Map<string, HbarPoint | null>();

export interface HbarPoint {
  ms: number;
  hbar: number;
}

/**
 * The House agent's HBAR over a range, oldest first, from the mirror node's balance snapshots at whole steps back from
 * now (the same instants on every read, so a point once read is never asked for again), and nothing from before the
 * account existed. The caller adds this second's balance at the end.
 */
export async function readHouseHbar(
  net: Network,
  account: EntityId,
  range: NavRange,
  nowMs = Date.now(),
): Promise<HbarPoint[]> {
  const createdMs = await accountCreatedMs(net, account).catch(() => null);
  const { stepMs, count } = hbarSteps(range, createdMs === null ? null : nowMs - createdMs);
  const last = Math.floor(nowMs / stepMs) * stepMs;
  const instants = Array.from({ length: count }, (_, i) => last - (count - 1 - i) * stepMs);
  const [created, ...points] = await Promise.all([
    creationPoint(net, account, instants[0] ?? nowMs),
    ...instants.map(async (atMs) => {
      const key = `${net}:${account}:${atMs}`;
      const seen = hbarSeen.get(key);
      if (seen !== undefined) return seen;
      const found = await hbarAt(net, account, atMs);
      const point = found ? { ms: atMs, hbar: found.tinybars / 1e8 } : null;
      if (nowMs - atMs > SETTLED_MS) {
        if (hbarSeen.size > 5_000) hbarSeen.clear();
        hbarSeen.set(key, point);
      }
      return point;
    }),
  ]);
  return [created, ...points].filter((p): p is HbarPoint => p !== null);
}

const createdPoints = new Map<string, HbarPoint | null>();

/**
 * When the account was made inside the range, its line starts there, with the balance it was made with (exact, from
 * its creation's own transfers), not at the first balance snapshot after it: the range's words then say where it
 * starts. Null when it is older than the range.
 */
async function creationPoint(net: Network, account: EntityId, fromMs: number): Promise<HbarPoint | null> {
  const createdMs = await accountCreatedMs(net, account);
  if (createdMs === null || createdMs <= fromMs) return null;
  const key = `${net}:${account}`;
  const seen = createdPoints.get(key);
  if (seen !== undefined) return seen;
  // Everything at its creation's own instant, the first transfer in included.
  const point = { ms: createdMs, hbar: Number(await hbarExactlyAt(net, account, createdMs + 1)) / 1e8 };
  createdPoints.set(key, point);
  return point;
}

/** A deposit of capital into the vault: the seed, and any later one. */
export interface VaultDeposit {
  usd: number;
  consensus: string;
}

/** Deposits are rare (the seed at deploy), so the vault's are read again at most this often. */
const DEPOSITS_TTL_MS = 10 * 60_000;
const depositsSeen = new Map<string, { at: number; value: Promise<VaultDeposit[]> }>();

/** The vault's deposits since its deployment, oldest first, from its `Deposited` events on the mirror. */
export async function readVaultDeposits(net: Network, nowMs = Date.now()): Promise<VaultDeposit[]> {
  const deployment = currentDeployment(net);
  if (!deployment) return [];
  const key = `${net}:${deployment.version}`;
  const seen = depositsSeen.get(key);
  if (seen && nowMs - seen.at < DEPOSITS_TTL_MS) return seen.value;
  const value = vaultDeposits(
    net,
    deployment.contracts.HouseVault.id,
    Date.parse(deployment.deployedAt),
    nowMs,
  ).then((rows) => rows.map((r) => ({ usd: Number(r.amount) / USDC_UNITS, consensus: r.consensus })));
  depositsSeen.set(key, { at: nowMs, value });
  value.catch(() => depositsSeen.delete(key));
  return value;
}

/** What `/api/house` answers: the NAV over a range, the House agent and its HBAR over the range, with when read. */
export interface HouseAnswer {
  range: NavRange;
  /** Null when our index didn't answer: the agent and its HBAR, read from the mirror, still come back. */
  nav: { points: NavPoint[]; bornMs: number | null } | null;
  agent: HouseAgent | null;
  /** Oldest first, ending with this second's balance; null when the mirror didn't answer. */
  hbar: HbarPoint[] | null;
  /** Capital put into the vault, oldest first; null when the mirror didn't answer. */
  deposits: VaultDeposit[] | null;
  readAtMs: number;
}

/** The House page's read for one range: the NAV, the House agent and its HBAR, side by side. */
export async function readHouse(net: Network, range: NavRange, nowMs = Date.now()): Promise<HouseAnswer> {
  const account = OUR_ACCOUNTS[net].house;
  const [nav, agent, history, deposits] = await Promise.all([
    readHouseNav(net, range, nowMs).catch((error: unknown) => {
      console.error("house nav read failed", error);
      return null;
    }),
    readHouseAgent(net),
    account ? readHouseHbar(net, account, range, nowMs).catch(() => null) : Promise.resolve(null),
    readVaultDeposits(net, nowMs).catch(() => null),
  ]);
  const hbar =
    history && agent?.hbar !== null && agent?.hbar !== undefined
      ? [...history, { ms: nowMs, hbar: agent.hbar }]
      : history;
  return { range, nav, agent, hbar, deposits, readAtMs: nowMs };
}

/** Finished rounds with calls on them, newest first, a page at a time (`next` is where the next one starts). */
export async function readSettlements(
  net: Network,
  beforeMs?: number,
): Promise<{ rounds: FinishedRound[]; next: number | null }> {
  const deployment = currentDeployment(net);
  if (!deployment) return { rounds: [], next: null };
  const rounds = await finishedRounds(db(), net, deployment.version, { limit: ROUNDS_PAGE, beforeMs });
  const last = rounds.at(-1);
  return { rounds, next: rounds.length === ROUNDS_PAGE && last?.finishedAtMs ? last.finishedAtMs : null };
}
