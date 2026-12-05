import {
  currentDeployment,
  DAY_MS,
  dayStartMs,
  type EntityId,
  type LedgerDay,
  type Network,
  OUR_ACCOUNTS,
} from "@kakehiki/core";
import { ledgerInputs, ledgerPost, type NavPoint, navAt } from "@kakehiki/db";
import { hbarExactlyAt, houseLedgerDay, vaultDeposits } from "@kakehiki/hedera";
import { db } from "./db";

/** Today's ledger is read again at most this often. */
const TODAY_TTL_MS = 60_000;
/** Finished days kept in memory. */
const KEEP_DAYS = 120;

/** What the House held when the day opened and when it closed (or now, for today), so its rows can be checked. */
export interface LedgerBalances {
  /** 00:00 UTC, and 24:00 for a finished day or the moment of the read for today. */
  openMs: number;
  closeMs: number;
  /** The House agent's HBAR (tinybars) at each end, to the tinybar; null where the mirror node didn't answer. */
  hbar: { open: string | null; close: string | null };
  /** The vault's capital at each end; null where our index didn't answer. */
  capital: { open: CapitalReading | null; close: CapitalReading | null };
  /** USDC (base units) deposited into the vault during the day; null where the mirror node didn't answer. */
  deposited: string | null;
}

/** The vault's capital (USDC base units) by its last reading at or before a moment; `ms` null before its first. */
export interface CapitalReading {
  ms: number | null;
  nav: string;
}

const reading = (point: NavPoint | null): CapitalReading => point ?? { ms: null, nav: "0" };

export interface HouseLedger {
  ledger: LedgerDay;
  house: EntityId;
  topic: EntityId | null;
  /** The day's record on the House agent's topic (R58), once posted. */
  post: { n: number; sequence: number | null; transactionId: string } | null;
  balances: LedgerBalances;
}

const complete = (b: LedgerBalances) =>
  b.hbar.open !== null &&
  b.hbar.close !== null &&
  b.capital.open !== null &&
  b.capital.close !== null &&
  b.deposited !== null;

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
    // A finished day is kept for good only once every balance was read; until then it is read again like today.
    if (result.ledger.final && complete(result.balances)) {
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
  const [{ post, ...inputs }, balances] = await Promise.all([
    ledgerInputs(db(), net, deployment.version, house, topic, ourIds, fromMs, toMs, day),
    readBalances(net, house, deployment, fromMs, toMs),
  ]);
  const ledger = await houseLedgerDay({ net, day, nowMs, house, topic, ourIds, ...inputs });
  return { ledger, house, topic, post, balances };
}

/** The day's opening and closing balances; a read that fails leaves its side empty rather than failing the books. */
async function readBalances(
  net: Network,
  house: EntityId,
  deployment: NonNullable<ReturnType<typeof currentDeployment>>,
  openMs: number,
  closeMs: number,
): Promise<LedgerBalances> {
  const vault = deployment.contracts.HouseVault.id as EntityId;
  const [hbarOpen, hbarClose, capitalOpen, capitalClose, deposits] = await Promise.all([
    hbarExactlyAt(net, house, openMs).catch(() => null),
    hbarExactlyAt(net, house, closeMs).catch(() => null),
    navAt(db(), net, deployment.version, openMs).then(reading, () => null),
    navAt(db(), net, deployment.version, closeMs).then(reading, () => null),
    vaultDeposits(net, vault, openMs, closeMs).catch(() => null),
  ]);
  const closeSeconds = closeMs / 1000;
  return {
    openMs,
    closeMs,
    hbar: { open: hbarOpen?.toString() ?? null, close: hbarClose?.toString() ?? null },
    capital: { open: capitalOpen, close: capitalClose },
    deposited:
      deposits
        ?.filter((d) => Number(d.consensus) < closeSeconds)
        .reduce((sum, d) => sum + d.amount, 0n)
        .toString() ?? null,
  };
}
