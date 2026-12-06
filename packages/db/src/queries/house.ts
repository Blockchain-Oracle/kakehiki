import type { Asset, Cadence, Network } from "@kakehiki/core";
import { and, desc, eq, gte, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import type { Db } from "../client";
import {
  agents,
  contractEvents,
  decisions,
  hcsRecords,
  positions,
  requests,
  rounds,
  testAccounts,
  testTopUps,
  vaultSnapshots,
} from "../schema";

/**
 * What the House page and the House's daily ledger read from the indexer: the vault's NAV over time, the rounds that
 * finished with calls on them, a day's calls with how each ended, and the settlement fees the vault paid the House
 * agent. Amounts are decimal strings of USDC base units.
 */

export interface NavPoint {
  ms: number;
  nav: string;
}

/** The vault's NAV since `sinceMs`, the last reading in each `stepMs` bucket, oldest first. */
export async function navHistory(
  db: Db,
  net: Network,
  version: string,
  sinceMs: number,
  stepMs: number,
): Promise<NavPoint[]> {
  // DISTINCT ON and ORDER BY must be the same expression: as two bound parameters Postgres can't tell they are, so the
  // bucket (a whole number of ms we computed) goes in as a literal.
  const step = Math.max(1, Math.floor(stepMs));
  const bucket = sql`${vaultSnapshots.atMs} / ${sql.raw(String(step))}`;
  const rows = await db
    .selectDistinctOn([bucket], { ms: vaultSnapshots.atMs, nav: vaultSnapshots.nav })
    .from(vaultSnapshots)
    .where(
      and(
        eq(vaultSnapshots.net, net),
        eq(vaultSnapshots.version, version),
        gte(vaultSnapshots.atMs, sinceMs),
      ),
    )
    .orderBy(bucket, desc(vaultSnapshots.atMs));
  return rows.map((r) => ({ ms: Number(r.ms), nav: r.nav.toString() })).sort((a, b) => a.ms - b.ms);
}

/** The vault's NAV as its last reading at or before `atMs` had it: a day's opening and closing balance. */
export async function navAt(db: Db, net: Network, version: string, atMs: number): Promise<NavPoint | null> {
  const [row] = await db
    .select({ ms: vaultSnapshots.atMs, nav: vaultSnapshots.nav })
    .from(vaultSnapshots)
    .where(
      and(eq(vaultSnapshots.net, net), eq(vaultSnapshots.version, version), lte(vaultSnapshots.atMs, atMs)),
    )
    .orderBy(desc(vaultSnapshots.atMs))
    .limit(1);
  return row ? { ms: Number(row.ms), nav: row.nav.toString() } : null;
}

/** When the vault's first reading on this deployment was taken: where "All" starts. */
export async function firstSnapshotMs(db: Db, net: Network, version: string): Promise<number | null> {
  const [row] = await db
    .select({ ms: sql<string>`min(${vaultSnapshots.atMs})` })
    .from(vaultSnapshots)
    .where(and(eq(vaultSnapshots.net, net), eq(vaultSnapshots.version, version)));
  return row?.ms ? Number(row.ms) : null;
}

export interface FinishedRound {
  idx: number;
  asset: Asset;
  cadence: Cadence;
  startMs: number;
  endMs: number;
  status: "settled" | "voided";
  upWon: boolean | null;
  /** What the round left the House: stakes in less winners paid, signed. Null for a voided round. */
  houseResult: string | null;
  positionCount: number;
  finishedTx: string | null;
  finishedAtMs: number | null;
}

/** Rounds that finished with calls on them, newest first (before `beforeMs` for the next page). */
export async function finishedRounds(
  db: Db,
  net: Network,
  version: string,
  opts: { limit: number; beforeMs?: number },
): Promise<FinishedRound[]> {
  const rows = await db
    .select()
    .from(rounds)
    .where(
      and(
        eq(rounds.net, net),
        eq(rounds.version, version),
        inArray(rounds.status, ["settled", "voided"]),
        sql`${rounds.positionCount} > 0`,
        opts.beforeMs !== undefined ? lt(rounds.finishedAtMs, opts.beforeMs) : undefined,
      ),
    )
    .orderBy(desc(rounds.finishedAtMs))
    .limit(opts.limit);
  return rows.map((r) => ({
    idx: r.idx,
    asset: r.asset,
    cadence: r.cadence,
    startMs: Number(r.startMs),
    endMs: Number(r.endMs),
    status: r.status as "settled" | "voided",
    upWon: r.upWon,
    houseResult: r.status === "settled" && r.houseResult !== null ? r.houseResult.toString() : null,
    positionCount: r.positionCount,
    finishedTx: r.finishedTx,
    finishedAtMs: r.finishedAtMs === null ? null : Number(r.finishedAtMs),
  }));
}

export interface LedgerCall {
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
  paidAmount: string | null;
  /** What a sale back paid the owner, when it was sold. */
  proceeds: string | null;
  roundStatus: "open" | "settled" | "voided";
  upWon: boolean | null;
  enteredTx: string;
  finishedTx: string | null;
  finishedAtMs: number;
}

/** The calls whose rounds finished in [fromMs, toMs): one ledger row each, oldest first. */
export async function ledgerCalls(
  db: Db,
  net: Network,
  version: string,
  fromMs: number,
  toMs: number,
): Promise<LedgerCall[]> {
  const rows = await db
    .select({
      positionId: positions.id,
      owner: positions.owner,
      agent: positions.agent,
      asset: rounds.asset,
      cadence: rounds.cadence,
      side: positions.side,
      startMs: rounds.startMs,
      status: positions.status,
      stake: positions.stake,
      payout: positions.payout,
      paidAmount: positions.paidAmount,
      roundStatus: rounds.status,
      upWon: rounds.upWon,
      enteredTx: positions.enteredTx,
      finishedTx: rounds.finishedTx,
      finishedAtMs: rounds.finishedAtMs,
    })
    .from(positions)
    .innerJoin(
      rounds,
      and(
        eq(rounds.net, positions.net),
        eq(rounds.version, positions.version),
        eq(rounds.idx, positions.roundIdx),
      ),
    )
    .where(
      and(
        eq(positions.net, net),
        eq(positions.version, version),
        gte(rounds.finishedAtMs, fromMs),
        lt(rounds.finishedAtMs, toMs),
      ),
    )
    .orderBy(rounds.finishedAtMs, positions.id);
  if (rows.length === 0) return [];
  const sales = await db
    .select({ positionId: requests.positionId, proceeds: requests.proceeds })
    .from(requests)
    .where(
      and(
        eq(requests.net, net),
        eq(requests.version, version),
        eq(requests.kind, "sell"),
        eq(requests.status, "filled"),
        isNotNull(requests.proceeds),
        inArray(
          requests.positionId,
          rows.map((r) => r.positionId),
        ),
      ),
    );
  const proceeds = new Map(sales.map((s) => [Number(s.positionId), s.proceeds?.toString() ?? null]));
  return rows.map((r) => ({
    positionId: r.positionId,
    owner: r.owner,
    agent: r.agent,
    asset: r.asset,
    cadence: r.cadence,
    side: r.side,
    startMs: Number(r.startMs),
    status: r.status,
    stake: r.stake.toString(),
    payout: r.payout.toString(),
    paidAmount: r.paidAmount === null ? null : r.paidAmount.toString(),
    proceeds: proceeds.get(r.positionId) ?? null,
    roundStatus: r.roundStatus,
    upWon: r.upWon,
    enteredTx: r.enteredTx,
    finishedTx: r.finishedTx,
    finishedAtMs: Number(r.finishedAtMs),
  }));
}

export interface HouseFee {
  fee: string;
  tx: string;
  atMs: number;
}

/** The settlement fees the vault paid the House agent in [fromMs, toMs) (D27), oldest first. */
export async function houseFees(
  db: Db,
  net: Network,
  version: string,
  fromMs: number,
  toMs: number,
): Promise<HouseFee[]> {
  const rows = await db
    .select({ args: contractEvents.args, tx: contractEvents.txHash, atMs: contractEvents.atMs })
    .from(contractEvents)
    .where(
      and(
        eq(contractEvents.net, net),
        eq(contractEvents.version, version),
        eq(contractEvents.name, "HouseFee"),
        gte(contractEvents.atMs, fromMs),
        lt(contractEvents.atMs, toMs),
      ),
    )
    .orderBy(contractEvents.atMs);
  return rows
    .map((r) => ({ fee: String((r.args as { fee?: string }).fee ?? "0"), tx: r.tx, atMs: Number(r.atMs) }))
    .filter((f) => f.fee !== "0");
}

/** The EVM addresses of every test account our server made on `net`: counterparties we funded. */
export async function testAccountAddresses(db: Db, net: Network): Promise<Set<string>> {
  const rows = await db
    .select({ evm: testAccounts.evmAddress })
    .from(testAccounts)
    .where(and(eq(testAccounts.net, net), isNotNull(testAccounts.evmAddress)));
  return new Set(rows.map((r) => (r.evm ?? "").toLowerCase()).filter(Boolean));
}

/**
 * Every account our funder sent test funds to on `net`, test accounts and wallets people brought alike: a call from
 * one of them is funded by us, not outside revenue (R52).
 */
export async function toppedUpAccounts(db: Db, net: Network): Promise<string[]> {
  const rows = await db
    .selectDistinct({ accountId: testTopUps.accountId })
    .from(testTopUps)
    .where(and(eq(testTopUps.net, net), eq(testTopUps.state, "sent")));
  return rows.map((r) => r.accountId);
}

/**
 * The House agent's thinking in [fromMs, toMs): how many decisions it made, how many of those a model made, and the
 * transaction of a `pay_thinking` decision for that day, once it has paid the day's model cost back on chain.
 */
export async function agentThinking(
  db: Db,
  net: Network,
  account: string,
  fromMs: number,
  toMs: number,
  day: string,
): Promise<{ decisions: number; withModel: number; paymentTx: string | null }> {
  const from = new Date(fromMs);
  const to = new Date(toMs);
  const [counts] = await db
    .select({
      decisions: sql<string>`count(*)`,
      withModel: sql<string>`count(${decisions.model})`,
    })
    .from(decisions)
    .innerJoin(agents, eq(agents.id, decisions.agentId))
    .where(
      and(
        eq(decisions.net, net),
        eq(agents.accountId, account),
        gte(decisions.createdAt, from),
        lt(decisions.createdAt, to),
      ),
    );
  const [paid] = await db
    .select({ tx: decisions.executionTxId })
    .from(decisions)
    .innerJoin(agents, eq(agents.id, decisions.agentId))
    .where(
      and(
        eq(decisions.net, net),
        eq(agents.accountId, account),
        eq(decisions.action, "pay_thinking"),
        sql`${decisions.inputs}->>'day' = ${day}`,
        isNotNull(decisions.executionTxId),
      ),
    )
    .limit(1);
  return {
    decisions: Number(counts?.decisions ?? 0),
    withModel: Number(counts?.withModel ?? 0),
    paymentTx: paid?.tx ?? null,
  };
}

/** The day's ledger record on the House agent's topic (R58), when posted: its place in the topic, once confirmed. */
export async function ledgerPost(
  db: Db,
  net: Network,
  topicId: string,
  day: string,
): Promise<{ n: number; sequence: number | null; transactionId: string } | null> {
  const [row] = await db
    .select({ n: hcsRecords.n, sequence: hcsRecords.sequence, transactionId: hcsRecords.transactionId })
    .from(hcsRecords)
    .where(
      and(
        eq(hcsRecords.net, net),
        eq(hcsRecords.topicId, topicId),
        sql`${hcsRecords.body}::jsonb->>'t' = 'ledger'`,
        sql`${hcsRecords.body}::jsonb->>'day' = ${day}`,
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Agent accounts whose owner is one of `owners`: agents we run count as ours when their calls are labelled. */
export async function agentAccountsOwnedBy(
  db: Db,
  net: Network,
  owners: readonly string[],
): Promise<string[]> {
  if (owners.length === 0) return [];
  const rows = await db
    .select({ account: agents.accountId })
    .from(agents)
    .where(and(eq(agents.net, net), inArray(agents.ownerAccount, [...owners]), isNotNull(agents.accountId)));
  return rows.map((r) => r.account).filter((a): a is string => a !== null);
}

/** Everything the House's books for one window need from the database, read side by side. */
export async function ledgerInputs(
  db: Db,
  net: Network,
  version: string,
  house: string,
  topic: string | null,
  ourIds: readonly string[],
  fromMs: number,
  toMs: number,
  day: string,
) {
  const [calls, fees, testAddresses, thinking, post, agentsOurs, toppedUp] = await Promise.all([
    ledgerCalls(db, net, version, fromMs, toMs),
    houseFees(db, net, version, fromMs, toMs),
    testAccountAddresses(db, net),
    agentThinking(db, net, house, fromMs, toMs, day),
    topic ? ledgerPost(db, net, topic, day) : Promise.resolve(null),
    agentAccountsOwnedBy(db, net, ourIds),
    toppedUpAccounts(db, net),
  ]);
  return { calls, fees, testAddresses, thinking, post, agentsOurs, toppedUp };
}
