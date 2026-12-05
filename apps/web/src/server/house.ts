import {
  currentDeployment,
  type EntityId,
  NETWORK_CONFIG,
  type Network,
  OUR_ACCOUNTS,
  USDC_UNITS,
} from "@kakehiki/core";
import { type FinishedRound, finishedRounds, firstSnapshotMs, navHistory } from "@kakehiki/db";
import { accountInfo, hbarAt, type TopicDecision, tokenRelationship, topicDecisions } from "@kakehiki/hedera";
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
  /** Its latest hold or resume of new risk: why it holds, when it does. */
  hold: TopicDecision | null;
}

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
  const { stepMs, count } = HBAR_STEPS[range];
  const last = Math.floor(nowMs / stepMs) * stepMs;
  const instants = Array.from({ length: count }, (_, i) => last - (count - 1 - i) * stepMs);
  const points = await Promise.all(
    instants.map(async (atMs) => {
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
  );
  return points.filter((p): p is HbarPoint => p !== null);
}

/** What `/api/house` answers: the NAV over a range, the House agent and its HBAR over the range, with when read. */
export interface HouseAnswer {
  range: NavRange;
  nav: { points: NavPoint[]; bornMs: number | null };
  agent: HouseAgent | null;
  /** Oldest first, ending with this second's balance; null when the mirror didn't answer. */
  hbar: HbarPoint[] | null;
  readAtMs: number;
}

/** The House page's read for one range: the NAV, the House agent and its HBAR, side by side. */
export async function readHouse(net: Network, range: NavRange, nowMs = Date.now()): Promise<HouseAnswer> {
  const account = OUR_ACCOUNTS[net].house;
  const [nav, agent, history] = await Promise.all([
    readHouseNav(net, range, nowMs),
    readHouseAgent(net),
    account ? readHouseHbar(net, account, range, nowMs).catch(() => null) : Promise.resolve(null),
  ]);
  const hbar =
    history && agent?.hbar !== null && agent?.hbar !== undefined
      ? [...history, { ms: nowMs, hbar: agent.hbar }]
      : history;
  return { range, nav, agent, hbar, readAtMs: nowMs };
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
