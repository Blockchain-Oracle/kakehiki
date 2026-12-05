import type { Asset, Cadence, Network } from "@kakehiki/core";
import { and, desc, eq, gte, inArray, lt, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "../client";
import { boundaryPrices, positions, requests, rounds } from "../schema";

const openPrice = alias(boundaryPrices, "open_price");
const closePrice = alias(boundaryPrices, "close_price");

/** A boundary price as PriceGate recorded it: raw at its decimals, the second Supra observed it, when it was recorded. */
export interface RecordedPrice {
  price: string;
  decimals: number;
  observedMs: number;
  recordedAtMs: number;
}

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
    /** Its opening and closing prices as PriceGate recorded them (raw at their decimals), once recorded. */
    open: RecordedPrice | null;
    close: RecordedPrice | null;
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

/** Positions with their round and its recorded boundary prices: the one shape every call view reads. */
function positionRows(db: Db) {
  return db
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
      openPrice: openPrice.price,
      openDecimals: openPrice.decimals,
      openObservedMs: openPrice.observedMs,
      openRecordedAtMs: openPrice.recordedAtMs,
      closePrice: closePrice.price,
      closeDecimals: closePrice.decimals,
      closeObservedMs: closePrice.observedMs,
      closeRecordedAtMs: closePrice.recordedAtMs,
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
    .leftJoin(
      openPrice,
      and(
        eq(openPrice.net, rounds.net),
        eq(openPrice.version, rounds.version),
        eq(openPrice.asset, rounds.asset),
        eq(openPrice.boundaryMs, rounds.startMs),
      ),
    )
    .leftJoin(
      closePrice,
      and(
        eq(closePrice.net, rounds.net),
        eq(closePrice.version, rounds.version),
        eq(closePrice.asset, rounds.asset),
        eq(closePrice.boundaryMs, rounds.endMs),
      ),
    );
}

type PositionRow = Awaited<ReturnType<typeof positionRows>>[number];
type SellRow = MyPosition["sell"];

function toPosition(r: PositionRow, sell: SellRow): MyPosition {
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
      open:
        r.openPrice !== null &&
        r.openDecimals !== null &&
        r.openObservedMs !== null &&
        r.openRecordedAtMs !== null
          ? {
              price: r.openPrice.toString(),
              decimals: r.openDecimals,
              observedMs: r.openObservedMs,
              recordedAtMs: r.openRecordedAtMs,
            }
          : null,
      close:
        r.closePrice !== null &&
        r.closeDecimals !== null &&
        r.closeObservedMs !== null &&
        r.closeRecordedAtMs !== null
          ? {
              price: r.closePrice.toString(),
              decimals: r.closeDecimals,
              observedMs: r.closeObservedMs,
              recordedAtMs: r.closeRecordedAtMs,
            }
          : null,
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
}

/**
 * An account's calls on the current deployment, newest first: every position its addresses hold (an account can sign
 * as its EVM alias or its long-zero form, so both are asked for) with its round's state and its latest sell-back.
 * With `sinceMs`, those entered since then or still unsettled whatever their age (a series page and the results it
 * says); without it, all of them, a page at a time below `beforeId` (Portfolio's Calls).
 */
export async function myPositions(
  db: Db,
  net: Network,
  version: string,
  owners: readonly string[],
  opts: { sinceMs?: number; beforeId?: number; limit: number },
): Promise<MyPosition[]> {
  if (owners.length === 0) return [];
  const where: (SQL | undefined)[] = [
    eq(positions.net, net),
    eq(positions.version, version),
    inArray(positions.owner, [...owners]),
  ];
  if (opts.sinceMs !== undefined) {
    where.push(
      or(gte(positions.enteredAtMs, opts.sinceMs), inArray(positions.status, ["open", "claimable"])),
    );
  }
  if (opts.beforeId !== undefined) where.push(lt(positions.id, opts.beforeId));
  const rows = await positionRows(db)
    .where(and(...where))
    .orderBy(...(opts.sinceMs !== undefined ? [desc(positions.enteredAtMs)] : []), desc(positions.id))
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
    return toPosition(
      r,
      sell
        ? {
            id: sell.id,
            status: sell.status,
            minProceeds: sell.minProceeds?.toString() ?? null,
            proceeds: sell.proceeds?.toString() ?? null,
            createdS: sell.createdS,
            closedTx: sell.closedTx,
          }
        : null,
    );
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

/** One call by its id on the current deployment (its share card), without its sell-backs; null if there's none. */
export async function positionById(
  db: Db,
  net: Network,
  version: string,
  id: number,
): Promise<MyPosition | null> {
  const rows = await positionRows(db)
    .where(and(eq(positions.net, net), eq(positions.version, version), eq(positions.id, id)))
    .limit(1);
  const row = rows[0];
  return row ? toPosition(row, null) : null;
}
