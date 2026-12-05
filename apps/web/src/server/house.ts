import {
  currentDeployment,
  type EntityId,
  NETWORK_CONFIG,
  type Network,
  OUR_ACCOUNTS,
  USDC_UNITS,
} from "@kakehiki/core";
import { type FinishedRound, finishedRounds, firstSnapshotMs, navHistory } from "@kakehiki/db";
import { accountInfo, type TopicDecision, tokenRelationship, topicDecisions } from "@kakehiki/hedera";
import { db } from "./db";

export const NAV_RANGES = ["1D", "1W", "All"] as const;
export type NavRange = (typeof NAV_RANGES)[number];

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
