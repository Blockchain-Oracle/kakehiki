import type { Asset, Cadence, Network } from "@kakehiki/core";
import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import type { Db } from "../client";
import { positions, requests, rounds } from "../schema";

/** One of an account's calls, with its round and where its money stands. */
export interface MyPosition {
  id: number;
  roundIdx: number;
  asset: Asset;
  cadence: Cadence;
  startMs: number;
  endMs: number;
  lane: "next" | "live";
  side: "up" | "down";
  /** The agent that made it for its owner, if any. */
  agent: string | null;
  owner: string;
  stake: string;
  payout: string;
  /** Price per share paid, WAD. */
  price: string;
  status: "open" | "paid" | "claimable" | "refunded" | "sold" | "lost";
  paidAmount: string | null;
  /** The HTS code of its payment (22 is success; anything else left it claimable). */
  payCode: number | null;
  enteredTx: string;
  paidTx: string | null;
  enteredAtMs: number;
  round: {
    status: "open" | "settled" | "voided";
    upWon: boolean | null;
    finishedTx: string | null;
    finishedAtMs: number | null;
  };
  /** Its latest sell-back request, if any. */
  sell: {
    id: number;
    status: "pending" | "filled" | "not_filled" | "expired";
    minProceeds: string | null;
    proceeds: string | null;
    createdS: number;
    closedTx: string | null;
  } | null;
}

/** A live entry request of the account's still waiting for its fill (or just ended), newest first. */
export interface MyRequest {
  id: number;
  roundIdx: number;
  asset: Asset;
  side: "up" | "down";
  stake: string | null;
  maxPrice: string | null;
  status: "pending" | "filled" | "not_filled" | "expired";
  createdS: number;
  requestedTx: string;
  positionId: number | null;
  agent: string | null;
}

/**
 * An account's calls on the current deployment, newest first: every position its addresses hold (an account can sign
 * as its EVM alias or its long-zero form, so both are asked for) with its round's state and its latest sell-back,
 * entered since `sinceMs` or still unsettled whatever its age.
 */
export async function myPositions(
  db: Db,
  net: Network,
  version: string,
  owners: readonly string[],
  opts: { sinceMs: number; limit: number },
): Promise<MyPosition[]> {
  if (owners.length === 0) return [];
  const rows = await db
    .select({
      id: positions.id,
      roundIdx: positions.roundIdx,
      asset: rounds.asset,
      cadence: rounds.cadence,
      startMs: rounds.startMs,
      endMs: rounds.endMs,
      lane: positions.lane,
      side: positions.side,
      agent: positions.agent,
      owner: positions.owner,
      stake: positions.stake,
      payout: positions.payout,
      price: positions.price,
      status: positions.status,
      paidAmount: positions.paidAmount,
      payCode: positions.payCode,
      enteredTx: positions.enteredTx,
      paidTx: positions.paidTx,
      enteredAtMs: positions.enteredAtMs,
      roundStatus: rounds.status,
      upWon: rounds.upWon,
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
        inArray(positions.owner, [...owners]),
        or(gte(positions.enteredAtMs, opts.sinceMs), inArray(positions.status, ["open", "claimable"])),
      ),
    )
    .orderBy(desc(positions.enteredAtMs), desc(positions.id))
    .limit(opts.limit);
  if (rows.length === 0) return [];

  const sells = await db
    .select({
      id: requests.id,
      positionId: requests.positionId,
      status: requests.status,
      minProceeds: requests.minProceeds,
      proceeds: requests.proceeds,
      createdS: requests.createdS,
      closedTx: requests.closedTx,
    })
    .from(requests)
    .where(
      and(
        eq(requests.net, net),
        eq(requests.version, version),
        eq(requests.kind, "sell"),
        inArray(
          requests.positionId,
          rows.map((r) => r.id),
        ),
      ),
    )
    .orderBy(desc(requests.createdS));
  const latestSell = new Map<number, (typeof sells)[number]>();
  for (const s of sells)
    if (s.positionId !== null && !latestSell.has(s.positionId)) latestSell.set(s.positionId, s);

  return rows.map((r) => {
    const sell = latestSell.get(r.id);
    return {
      id: r.id,
      roundIdx: r.roundIdx,
      asset: r.asset,
      cadence: r.cadence,
      startMs: r.startMs,
      endMs: r.endMs,
      lane: r.lane,
      side: r.side,
      agent: r.agent,
      owner: r.owner,
      stake: r.stake.toString(),
      payout: r.payout.toString(),
      price: r.price.toString(),
      status: r.status,
      paidAmount: r.paidAmount?.toString() ?? null,
      payCode: r.payCode,
      enteredTx: r.enteredTx,
      paidTx: r.paidTx,
      enteredAtMs: r.enteredAtMs,
      round: {
        status: r.roundStatus,
        upWon: r.upWon,
        finishedTx: r.finishedTx,
        finishedAtMs: r.finishedAtMs,
      },
      sell: sell
        ? {
            id: sell.id,
            status: sell.status,
            minProceeds: sell.minProceeds?.toString() ?? null,
            proceeds: sell.proceeds?.toString() ?? null,
            createdS: sell.createdS,
            closedTx: sell.closedTx,
          }
        : null,
    };
  });
}

/** The account's live entry requests since `sinceS` (a reloaded page finds the one it was waiting on). */
export async function myRequests(
  db: Db,
  net: Network,
  version: string,
  owners: readonly string[],
  sinceS: number,
): Promise<MyRequest[]> {
  if (owners.length === 0) return [];
  const rows = await db
    .select({
      id: requests.id,
      roundIdx: requests.roundIdx,
      asset: requests.asset,
      side: requests.side,
      stake: requests.stake,
      maxPrice: requests.maxPrice,
      status: requests.status,
      createdS: requests.createdS,
      requestedTx: requests.requestedTx,
      positionId: requests.positionId,
      agent: requests.agent,
    })
    .from(requests)
    .where(
      and(
        eq(requests.net, net),
        eq(requests.version, version),
        eq(requests.kind, "entry"),
        inArray(requests.owner, [...owners]),
        gte(requests.createdS, sinceS),
      ),
    )
    .orderBy(desc(requests.createdS))
    .limit(20);
  return rows.map((r) => ({
    ...r,
    stake: r.stake?.toString() ?? null,
    maxPrice: r.maxPrice?.toString() ?? null,
  }));
}
