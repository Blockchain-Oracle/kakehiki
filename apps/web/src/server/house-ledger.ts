import {
  currentDeployment,
  DAY_MS,
  dayStartMs,
  type EntityId,
  type LedgerDay,
  type Network,
  OUR_ACCOUNTS,
} from "@kakehiki/core";
import { ledgerInputs, ledgerPost } from "@kakehiki/db";
import { houseLedgerDay } from "@kakehiki/hedera";
import { db } from "./db";

/** Today's ledger is read again at most this often. */
const TODAY_TTL_MS = 60_000;
/** Finished days kept in memory. */
const KEEP_DAYS = 120;

export interface HouseLedger {
  ledger: LedgerDay;
  house: EntityId;
  topic: EntityId | null;
  /** The day's record on the House agent's topic (R58), once posted. */
  post: { n: number; sequence: number | null; transactionId: string } | null;
}

/** What the page gets for a day: everything but the list of each fee, which it asks for one kind at a time. */
export type HouseBooks = Omit<HouseLedger, "ledger"> & { ledger: Omit<LedgerDay, "costTxs"> };

export function booksAnswer({ ledger, ...rest }: HouseLedger): HouseBooks {
  const { costTxs: _costTxs, ...day } = ledger;
  return { ...rest, ledger: day };
}

const finished = new Map<string, HouseLedger>();
const today = new Map<string, { at: number; value: Promise<HouseLedger> }>();

/**
 * One UTC day of the House's books: the calls whose rounds finished that day with who funded each caller, the fees the
 * vault paid the House agent, what the agent spent by kind and the top-ups it received, its thinking, and the record
 * of the day on its topic. A finished day is read once; today is read again at most once a minute.
 */
export async function houseLedger(
  net: Network,
  day: string,
  nowMs = Date.now(),
): Promise<HouseLedger | null> {
  const ours = OUR_ACCOUNTS[net];
  const deployment = currentDeployment(net);
  if (!ours.house || !deployment) return null;
  const key = `${net}:${deployment.version}:${day}`;
  const done = finished.get(key);
  if (done) {
    // The record may land after the day was cached: look again until it has a place in the topic.
    if (done.topic && done.post?.sequence == null) done.post = await ledgerPost(db(), net, done.topic, day);
    return done;
  }
  const cached = today.get(key);
  if (cached && nowMs - cached.at < TODAY_TTL_MS) return cached.value;
  const value = read(net, day, nowMs, ours.house, ours.houseTopic, ours.all, deployment);
  today.set(key, { at: nowMs, value });
  try {
    const result = await value;
    if (result.ledger.final) {
      if (finished.size >= KEEP_DAYS) finished.delete(finished.keys().next().value as string);
      finished.set(key, result);
      today.delete(key);
    }
    return result;
  } catch (error) {
    today.delete(key);
    throw error;
  }
}

async function read(
  net: Network,
  day: string,
  nowMs: number,
  house: EntityId,
  topic: EntityId | null,
  ourIds: readonly EntityId[],
  deployment: NonNullable<ReturnType<typeof currentDeployment>>,
): Promise<HouseLedger> {
  const fromMs = dayStartMs(day);
  const toMs = Math.min(fromMs + DAY_MS, nowMs);
  const { post, ...inputs } = await ledgerInputs(
    db(),
    net,
    deployment.version,
    house,
    topic,
    ourIds,
    fromMs,
    toMs,
    day,
  );
  const ledger = await houseLedgerDay({ net, day, nowMs, house, topic, ourIds, ...inputs });
  return { ledger, house, topic, post };
}
