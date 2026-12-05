import {
  currentDeployment,
  DAY_MS,
  dayStartMs,
  type EntityId,
  evmAddressToEntityId,
  type Funding,
  LEDGER_FIRST_DAY,
  type LedgerDay,
  NETWORK_CONFIG,
  type Network,
  OUR_ACCOUNTS,
  utcDay,
} from "@kakehiki/core";
import { ledgerInputs, ledgerPost, type NavPoint, navAt } from "@kakehiki/db";
import {
  accountByEvmAddress,
  accountCreatedMs,
  exactlyAt,
  houseLedgerDay,
  vaultDeposits,
} from "@kakehiki/hedera";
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
  /** The House agent's USDC (base units) at each end, to the unit: settlement fees come in, swaps spend it. */
  usdc: { open: string | null; close: string | null };
  /** The vault's capital at each end; null where our index didn't answer. */
  capital: { open: CapitalReading | null; close: CapitalReading | null };
  /** USDC (base units) deposited into the vault during the day; null where the mirror node didn't answer. */
  deposited: string | null;
  /** Each of those deposits, oldest first, with who sent it. */
  deposits: VaultDepositRow[] | null;
  /** When the House agent's account was made, if during this day: its opening balances are from before it existed. */
  agentOpenedMs: number | null;
}

/** A deposit into the vault during the day: the seed, or capital added later. */
export interface VaultDepositRow {
  amount: string;
  atMs: number;
  tx: string;
  /** The sender's account, when the mirror knows its EVM address. */
  from: EntityId | null;
  funding: Funding;
}

/** The vault's capital (USDC base units) by its last reading at or before a moment; `ms` null before its first. */
export interface CapitalReading {
  ms: number | null;
  nav: string;
}

const reading = (point: NavPoint | null): CapitalReading => point ?? { ms: null, nav: "0" };

export interface HouseLedger {
  /** The first day with books: the later of the day books began and the day the House agent's account was made. */
  firstDay: string;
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
  b.usdc.open !== null &&
  b.usdc.close !== null &&
  b.capital.open !== null &&
  b.capital.close !== null &&
  b.deposited !== null;

/** What the page gets for a day: everything but the list of each fee, which it asks for one kind at a time. */
export type HouseBooks = Omit<HouseLedger, "ledger"> & { ledger: Omit<LedgerDay, "costTxs"> };

export function booksAnswer({ ledger, ...rest }: HouseLedger): HouseBooks {
  const { costTxs: _costTxs, ...day } = ledger;
  return { ...rest, ledger: day };
}

/**
 * The first day the House has books on a network: none before its agent's account existed (a day before that would be
 * an empty page of nothing). When the mirror node can't say, the day books began.
 */
export async function booksFirstDay(net: Network): Promise<string> {
  const house = OUR_ACCOUNTS[net].house;
  const createdMs = house ? await accountCreatedMs(net, house).catch(() => null) : null;
  const booksBegan = dayStartMs(LEDGER_FIRST_DAY);
  return utcDay(Math.max(createdMs ?? booksBegan, booksBegan));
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
  const [{ post, ...inputs }, balances, firstDay] = await Promise.all([
    ledgerInputs(db(), net, deployment.version, house, topic, ourIds, fromMs, toMs, day),
    readBalances(net, house, ourIds, deployment, fromMs, toMs),
    booksFirstDay(net),
  ]);
  const ledger = await houseLedgerDay({ net, day, nowMs, house, topic, ourIds, ...inputs });
  return { firstDay, ledger, house, topic, post, balances };
}

/** The day's opening and closing balances; a read that fails leaves its side empty rather than failing the books. */
async function readBalances(
  net: Network,
  house: EntityId,
  ourIds: readonly EntityId[],
  deployment: NonNullable<ReturnType<typeof currentDeployment>>,
  openMs: number,
  closeMs: number,
): Promise<LedgerBalances> {
  const vault = deployment.contracts.HouseVault.id as EntityId;
  const usdc = NETWORK_CONFIG[net].usdc;
  const [open, close, capitalOpen, capitalClose, deposits, createdMs] = await Promise.all([
    exactlyAt(net, house, openMs, usdc).catch(() => null),
    exactlyAt(net, house, closeMs, usdc).catch(() => null),
    navAt(db(), net, deployment.version, openMs).then(reading, () => null),
    navAt(db(), net, deployment.version, closeMs).then(reading, () => null),
    vaultDeposits(net, vault, openMs, closeMs).catch(() => null),
    accountCreatedMs(net, house).catch(() => null),
  ]);
  const closeSeconds = closeMs / 1000;
  const inDay = deposits?.filter((d) => Number(d.consensus) < closeSeconds) ?? null;
  const rows = inDay
    ? await Promise.all(
        inDay.map(async (d): Promise<VaultDepositRow> => {
          // A long-zero address is the account itself; any other is an alias the mirror resolves.
          const from = d.from
            ? (evmAddressToEntityId(d.from) ?? (await accountByEvmAddress(net, d.from).catch(() => null)))
            : null;
          return {
            amount: d.amount.toString(),
            atMs: Math.floor(Number(d.consensus) * 1000),
            tx: d.txHash,
            from,
            funding: from !== null && ourIds.includes(from) ? "ours" : "outside",
          };
        }),
      )
    : null;
  return {
    openMs,
    closeMs,
    hbar: { open: open?.hbar.toString() ?? null, close: close?.hbar.toString() ?? null },
    usdc: { open: open?.token.toString() ?? null, close: close?.token.toString() ?? null },
    capital: { open: capitalOpen, close: capitalClose },
    deposited: inDay?.reduce((sum, d) => sum + d.amount, 0n).toString() ?? null,
    deposits: rows,
    agentOpenedMs: createdMs !== null && createdMs > openMs && createdMs < closeMs ? createdMs : null,
  };
}
