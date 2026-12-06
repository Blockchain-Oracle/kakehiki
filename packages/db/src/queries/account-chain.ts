import type { Network } from "@kakehiki/core";
import { and, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "../client";
import { contractEvents, positions, requests, rounds } from "../schema";

/** What reached an account on chain, named as Activity names it. */
export type ChainAction = "call" | "sell-back" | "collect" | "stake-back";

export interface ChainActivityRow {
  /** Unique across kinds and deployments: `entry:v3:32`, `paid:v3:90`. */
  key: string;
  action: ChainAction;
  /** Who did it: the owner, its agent, or the House paying it in its sweep. */
  actor: "person" | "agent" | "house";
  /** The agent's address (lowercase) when an agent made the call, or the paid position was an agent's. */
  agent: string | null;
  /** `accepted` while a live request waits for its fill; `cancelled` when it ended without one (its stake came back). */
  state: "done" | "accepted" | "cancelled";
  /** For `cancelled`: `not_filled` or `expired`. */
  failure: string | null;
  /** The owner's own transaction (the call or the request), or the payment's. */
  txId: string;
  amount: bigint | null;
  atMs: number;
  round: { asset: string; cadence: string; startMs: number; endMs: number; side: "up" | "down" };
}

/** A call's round: same network and deployment, by its index. */
const positionRound = and(
  eq(rounds.net, positions.net),
  eq(rounds.version, positions.version),
  eq(rounds.idx, positions.roundIdx),
);

/** The HTS code of a payment that went through: the House paid it in its sweep, not the owner collecting it. */
const PAID_BY_HOUSE = 22;

/**
 * An account's calls and payments as the chain has them, newest first, `limit` of each kind below `beforeMs`: next-lane
 * calls, live requests (filled, waiting or not filled), sell-backs, and the payouts and refunds that reached it. The
 * owner's own transaction is each row's link, so a row the app also wrote down can be matched to it. `actions` narrows
 * to Activity's filters.
 */
export async function chainActivity(
  db: Db,
  net: Network,
  owners: readonly string[],
  page: { limit: number; beforeMs?: number; actions?: readonly string[]; agent?: string },
): Promise<ChainActivityRow[]> {
  if (owners.length === 0) return [];
  const wants = (action: ChainAction) => !page.actions?.length || page.actions.includes(action);
  const owned = [...owners];
  const out: Promise<ChainActivityRow[]>[] = [];

  if (wants("call")) {
    // Next-lane calls: the owner's `enter` is the position's own transaction.
    out.push(
      db
        .select({
          version: positions.version,
          id: positions.id,
          agent: positions.agent,
          side: positions.side,
          stake: positions.stake,
          tx: positions.enteredTx,
          atMs: positions.enteredAtMs,
          asset: rounds.asset,
          cadence: rounds.cadence,
          startMs: rounds.startMs,
          endMs: rounds.endMs,
        })
        .from(positions)
        .innerJoin(rounds, positionRound)
        .where(
          and(
            eq(positions.net, net),
            inArray(positions.owner, owned),
            isNull(positions.requestId),
            page.agent ? eq(positions.agent, page.agent) : undefined,
            page.beforeMs !== undefined ? lt(positions.enteredAtMs, page.beforeMs) : undefined,
          ),
        )
        .orderBy(desc(positions.enteredAtMs))
        .limit(page.limit)
        .then((rows) =>
          rows.map(
            (r): ChainActivityRow => ({
              key: `call:${r.version}:${r.id}`,
              action: "call",
              actor: r.agent ? "agent" : "person",
              agent: r.agent,
              state: "done",
              failure: null,
              txId: r.tx,
              amount: r.stake,
              atMs: r.atMs,
              round: { asset: r.asset, cadence: r.cadence, startMs: r.startMs, endMs: r.endMs, side: r.side },
            }),
          ),
        ),
    );
  }

  // Live requests: an entry is a call (its request is the owner's transaction; the fill is the House's), a sell is a
  // sell-back. One that ended without a fill gave its stake back.
  const kinds = [
    ...(wants("call") ? (["entry"] as const) : []),
    ...(wants("sell-back") ? (["sell"] as const) : []),
  ];
  if (kinds.length > 0) {
    out.push(
      db
        .select({
          version: requests.version,
          kind: requests.kind,
          id: requests.id,
          agent: requests.agent,
          side: requests.side,
          status: requests.status,
          stake: requests.stake,
          proceeds: requests.proceeds,
          tx: requests.requestedTx,
          atMs: requests.requestedAtMs,
          asset: rounds.asset,
          cadence: rounds.cadence,
          startMs: rounds.startMs,
          endMs: rounds.endMs,
        })
        .from(requests)
        .innerJoin(
          rounds,
          and(
            eq(rounds.net, requests.net),
            eq(rounds.version, requests.version),
            eq(rounds.idx, requests.roundIdx),
          ),
        )
        .where(
          and(
            eq(requests.net, net),
            inArray(requests.kind, kinds),
            inArray(requests.owner, owned),
            page.agent ? eq(requests.agent, page.agent) : undefined,
            page.beforeMs !== undefined ? lt(requests.requestedAtMs, page.beforeMs) : undefined,
          ),
        )
        .orderBy(desc(requests.requestedAtMs))
        .limit(page.limit)
        .then((rows) =>
          rows.map((r): ChainActivityRow => {
            const ended = r.status === "not_filled" || r.status === "expired";
            const entry = r.kind === "entry";
            return {
              key: `${r.kind}:${r.version}:${r.id}`,
              action: entry ? "call" : "sell-back",
              actor: r.agent ? "agent" : "person",
              agent: r.agent,
              state: r.status === "pending" ? "accepted" : ended ? "cancelled" : "done",
              failure: ended ? r.status : null,
              txId: r.tx,
              // A call's stake; a sale's proceeds once it's filled (an unfilled one moved nothing).
              amount: entry ? r.stake : r.status === "filled" ? r.proceeds : null,
              atMs: r.atMs,
              round: { asset: r.asset, cadence: r.cadence, startMs: r.startMs, endMs: r.endMs, side: r.side },
            };
          }),
        ),
    );
  }

  if (wants("collect") || wants("stake-back")) {
    // Payouts and refunds, at their payment's consensus second (the House pays a round's winners in one transaction).
    const paidAtMs = sql<number>`coalesce(
      (select split_part(min(${contractEvents.consensusTs}), '.', 1)::bigint * 1000
         from ${contractEvents}
        where ${contractEvents.net} = ${positions.net} and ${contractEvents.txHash} = ${positions.paidTx}),
      ${rounds.finishedAtMs}, ${positions.enteredAtMs})`;
    const statuses = [
      ...(wants("collect") ? (["paid"] as const) : []),
      ...(wants("stake-back") ? (["refunded"] as const) : []),
    ];
    out.push(
      db
        .select({
          version: positions.version,
          id: positions.id,
          agent: positions.agent,
          side: positions.side,
          status: positions.status,
          amount: positions.paidAmount,
          payCode: positions.payCode,
          tx: positions.paidTx,
          atMs: paidAtMs,
          asset: rounds.asset,
          cadence: rounds.cadence,
          startMs: rounds.startMs,
          endMs: rounds.endMs,
        })
        .from(positions)
        .innerJoin(rounds, positionRound)
        .where(
          and(
            eq(positions.net, net),
            inArray(positions.owner, owned),
            inArray(positions.status, statuses),
            isNotNull(positions.paidTx),
            page.agent ? eq(positions.agent, page.agent) : undefined,
            page.beforeMs !== undefined ? sql`${paidAtMs} < ${page.beforeMs}` : undefined,
          ),
        )
        .orderBy(desc(paidAtMs))
        .limit(page.limit)
        .then((rows) =>
          rows.map(
            (r): ChainActivityRow => ({
              key: `paid:${r.version}:${r.id}`,
              action: r.status === "refunded" ? "stake-back" : "collect",
              actor: r.payCode === PAID_BY_HOUSE ? "house" : "person",
              agent: r.agent,
              state: "done",
              failure: null,
              txId: r.tx as string,
              amount: r.amount,
              atMs: Number(r.atMs),
              round: { asset: r.asset, cadence: r.cadence, startMs: r.startMs, endMs: r.endMs, side: r.side },
            }),
          ),
        ),
    );
  }

  return (await Promise.all(out)).flat().sort((a, b) => b.atMs - a.atMs);
}

/**
 * Of an account's live requests sent as `txIds`, the ones that ended without a fill, by transaction: a call or
 * sell-back whose transaction went through but that the House never filled reads as that, not as done.
 */
export async function unfilledRequests(
  db: Db,
  net: Network,
  txIds: readonly string[],
): Promise<Map<string, "not_filled" | "expired">> {
  if (txIds.length === 0) return new Map();
  const rows = await db
    .select({ tx: requests.requestedTx, status: requests.status })
    .from(requests)
    .where(
      and(
        eq(requests.net, net),
        inArray(requests.requestedTx, [...txIds]),
        inArray(requests.status, ["not_filled", "expired"]),
      ),
    );
  return new Map(rows.map((r) => [r.tx.toLowerCase(), r.status as "not_filled" | "expired"]));
}
