import type { Asset, Cadence, MarketStatusData, Network } from "@kakehiki/core";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "../client";
import {
  boundaryPrices,
  boundaryProofs,
  candles,
  contractEvents,
  marketStatus,
  positions,
  priceDemands,
  prices,
  requests,
  rounds,
} from "../schema";

/** One oracle second: unix ms and the price scaled by 10^decimals, as a decimal string. */
export interface PricePoint {
  asset: Asset;
  ms: number;
  price: string;
  decimals: number;
}

/** The market's health row (`market_status`) and when the worker last wrote it. */
export async function readMarketStatus(
  db: Db,
  net: Network,
): Promise<{ data: MarketStatusData; updatedAtMs: number } | null> {
  const [row] = await db
    .select({ data: marketStatus.data, updatedAt: marketStatus.updatedAt })
    .from(marketStatus)
    .where(eq(marketStatus.net, net));
  if (!row) return null;
  return { data: row.data as unknown as MarketStatusData, updatedAtMs: row.updatedAt.getTime() };
}

/** Every stored second since `sinceMs` (inclusive), oldest first: the charts' recent line and a reconnect's backfill. */
export async function pricePointsSince(
  db: Db,
  net: Network,
  sinceMs: number,
  assets?: readonly Asset[],
): Promise<PricePoint[]> {
  const rows = await db
    .select({
      asset: prices.asset,
      ms: prices.observedMs,
      price: prices.price,
      decimals: prices.decimals,
    })
    .from(prices)
    .where(
      and(
        eq(prices.net, net),
        gte(prices.observedMs, sinceMs),
        assets ? inArray(prices.asset, [...assets]) : undefined,
      ),
    )
    .orderBy(asc(prices.observedMs));
  return rows.map((r) => ({ asset: r.asset, ms: r.ms, price: r.price.toString(), decimals: r.decimals }));
}

/** The newest second per asset. */
export async function latestPrices(db: Db, net: Network): Promise<PricePoint[]> {
  const rows = await db
    .selectDistinctOn([prices.asset], {
      asset: prices.asset,
      ms: prices.observedMs,
      price: prices.price,
      decimals: prices.decimals,
    })
    .from(prices)
    .where(eq(prices.net, net))
    .orderBy(prices.asset, desc(prices.observedMs));
  return rows.map((r) => ({ asset: r.asset, ms: r.ms, price: r.price.toString(), decimals: r.decimals }));
}

/** Where a boundary's price came from: recorded on chain, the archiver's copy, or the poller's first second in it. */
export type StrikeSource = "chain" | "archive" | "poller";

export interface Strike {
  asset: Asset;
  boundaryMs: number;
  price: string;
  decimals: number;
  observedMs: number;
  source: StrikeSource;
  /** On chain only: when it was recorded (final 30 s later, D36) and its transaction. */
  recordedAtMs: number | null;
  txHash: string | null;
}

/**
 * Each boundary's price the way PriceGate fixes it (the first observation in [T, T + 5 s]), best source first: the
 * price recorded on chain for this deployment, then the archiver's copy, then the poller's own first second in the
 * window (the same Supra observation, until one of the others has it).
 */
export async function strikesAt(
  db: Db,
  net: Network,
  version: string | null,
  boundaries: readonly { asset: Asset; boundaryMs: number }[],
  windowMs: number,
): Promise<Strike[]> {
  if (boundaries.length === 0) return [];
  const ms = [...new Set(boundaries.map((b) => b.boundaryMs))];
  const [onChain, archived, polled] = await Promise.all([
    version
      ? db
          .select()
          .from(boundaryPrices)
          .where(
            and(
              eq(boundaryPrices.net, net),
              eq(boundaryPrices.version, version),
              inArray(boundaryPrices.boundaryMs, ms),
            ),
          )
      : Promise.resolve([]),
    db
      .select({
        asset: boundaryProofs.asset,
        boundaryMs: boundaryProofs.boundaryMs,
        price: boundaryProofs.price,
        decimals: boundaryProofs.decimals,
        observedMs: boundaryProofs.observedMs,
      })
      .from(boundaryProofs)
      .where(and(eq(boundaryProofs.net, net), inArray(boundaryProofs.boundaryMs, ms))),
    Promise.all(
      ms.map((boundaryMs) =>
        db
          .selectDistinctOn([prices.asset], {
            asset: prices.asset,
            price: prices.price,
            decimals: prices.decimals,
            observedMs: prices.observedMs,
          })
          .from(prices)
          .where(
            and(
              eq(prices.net, net),
              gte(prices.observedMs, boundaryMs),
              lte(prices.observedMs, boundaryMs + windowMs),
            ),
          )
          .orderBy(prices.asset, asc(prices.observedMs))
          .then((rows) => rows.map((r) => ({ ...r, boundaryMs }))),
      ),
    ).then((all) => all.flat()),
  ]);
  const key = (asset: string, boundaryMs: number) => `${asset}:${boundaryMs}`;
  const chain = new Map(onChain.map((r) => [key(r.asset, r.boundaryMs), r]));
  const archive = new Map(archived.map((r) => [key(r.asset, r.boundaryMs), r]));
  const poller = new Map(polled.map((r) => [key(r.asset, r.boundaryMs), r]));
  const out: Strike[] = [];
  for (const { asset, boundaryMs } of boundaries) {
    const k = key(asset, boundaryMs);
    const c = chain.get(k);
    if (c) {
      out.push({
        asset,
        boundaryMs,
        price: c.price.toString(),
        decimals: c.decimals,
        observedMs: c.observedMs,
        source: "chain",
        recordedAtMs: c.recordedAtMs,
        txHash: c.txHash,
      });
      continue;
    }
    const a = archive.get(k) ?? poller.get(k);
    if (a) {
      out.push({
        asset,
        boundaryMs,
        price: a.price.toString(),
        decimals: a.decimals,
        observedMs: a.observedMs,
        source: archive.has(k) ? "archive" : "poller",
        recordedAtMs: null,
        txHash: null,
      });
    }
  }
  return out;
}

export type RoundRow = typeof rounds.$inferSelect;

/** This deployment's rounds of the given series starting at the given times (the live and next ones). */
export async function roundsStarting(
  db: Db,
  net: Network,
  version: string,
  startMs: readonly number[],
): Promise<RoundRow[]> {
  if (startMs.length === 0) return [];
  return db
    .select()
    .from(rounds)
    .where(and(eq(rounds.net, net), eq(rounds.version, version), inArray(rounds.startMs, [...startMs])));
}

/** A series' finished rounds, newest first: Past rounds, 20 a page. */
export async function pastRounds(
  db: Db,
  net: Network,
  version: string,
  asset: Asset,
  cadence: Cadence,
  beforeMs: number,
  limit: number,
): Promise<RoundRow[]> {
  return db
    .select()
    .from(rounds)
    .where(
      and(
        eq(rounds.net, net),
        eq(rounds.version, version),
        eq(rounds.asset, asset),
        eq(rounds.cadence, cadence),
        sql`${rounds.endMs} <= ${beforeMs}`,
      ),
    )
    .orderBy(desc(rounds.startMs))
    .limit(limit);
}

export interface CallRow {
  positionId: number;
  roundIdx: number;
  asset: Asset;
  cadence: Cadence;
  startMs: number;
  endMs: number;
  lane: "next" | "live";
  side: "up" | "down";
  owner: string;
  agent: string | null;
  stake: string;
  payout: string;
  price: string;
  status: string;
  enteredTx: string;
  enteredAtMs: number;
  /** Live calls only: who filled the request (the House, an archiver backup, or the caller). */
  filler: string | null;
  /** The owner's Hedera ID, filled in by the web server from the mirror (an alias isn't one by itself). */
  ownerId?: string | null;
  /** The agent that made it, by name and id, filled in by the web server when it is one of ours (S03). */
  agentName?: string | null;
  agentId?: string | null;
}

/** The latest calls on the market (every lane, every owner), newest first, with their round and who filled them. */
export async function latestCalls(
  db: Db,
  net: Network,
  version: string,
  limit: number,
  filter?: { asset?: Asset; cadence?: Cadence; owner?: string; roundIdx?: number },
): Promise<CallRow[]> {
  const rows = await db
    .select({
      positionId: positions.id,
      roundIdx: positions.roundIdx,
      asset: rounds.asset,
      cadence: rounds.cadence,
      startMs: rounds.startMs,
      endMs: rounds.endMs,
      lane: positions.lane,
      side: positions.side,
      owner: positions.owner,
      agent: positions.agent,
      stake: positions.stake,
      payout: positions.payout,
      price: positions.price,
      status: positions.status,
      enteredTx: positions.enteredTx,
      enteredAtMs: positions.enteredAtMs,
      filler: requests.filler,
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
      requests,
      and(
        eq(requests.net, positions.net),
        eq(requests.version, positions.version),
        eq(requests.kind, "entry"),
        eq(requests.id, positions.requestId),
      ),
    )
    .where(
      and(
        eq(positions.net, net),
        eq(positions.version, version),
        filter?.asset ? eq(rounds.asset, filter.asset) : undefined,
        filter?.cadence ? eq(rounds.cadence, filter.cadence) : undefined,
        filter?.owner ? eq(positions.owner, filter.owner) : undefined,
        filter?.roundIdx !== undefined ? eq(positions.roundIdx, filter.roundIdx) : undefined,
      ),
    )
    .orderBy(desc(positions.enteredAtMs), desc(positions.id))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    stake: r.stake.toString(),
    payout: r.payout.toString(),
    price: r.price.toString(),
  }));
}

/** Coinbase 1-minute candles in [fromMs, toMs]: the charts' history before the live line. */
export async function candlesBetween(db: Db, asset: Asset, fromMs: number, toMs: number) {
  return db
    .select({
      ms: candles.minuteMs,
      open: candles.open,
      high: candles.high,
      low: candles.low,
      close: candles.close,
    })
    .from(candles)
    .where(and(eq(candles.asset, asset), gte(candles.minuteMs, fromMs), lte(candles.minuteMs, toMs)))
    .orderBy(asc(candles.minuteMs));
}

/**
 * The House's current address on a deployment: the last `HouseSet` the contract emitted (the deploy's own `house` is
 * null when it set the House after), lowercased like every owner and filler the indexer writes.
 */
export async function houseAddress(db: Db, net: Network, version: string): Promise<string | null> {
  const [row] = await db
    .select({ args: contractEvents.args })
    .from(contractEvents)
    .where(
      and(
        eq(contractEvents.net, net),
        eq(contractEvents.version, version),
        eq(contractEvents.contract, "RoundBook"),
        eq(contractEvents.name, "HouseSet"),
      ),
    )
    .orderBy(desc(contractEvents.consensusTs), desc(contractEvents.logIndex))
    .limit(1);
  const house = row?.args.house;
  return typeof house === "string" ? house.toLowerCase() : null;
}

/**
 * Asks for a boundary's price to go on chain (D46): the keeper records it from its own proofs or the archive's, and the
 * archiver posts its full proof. One row per boundary; asking again is a no-op. Answers whether it was already asked.
 */
export async function demandPrice(
  db: Db,
  net: Network,
  boundaryMs: number,
  requestedBy: string,
): Promise<boolean> {
  const inserted = await db
    .insert(priceDemands)
    .values({ net, boundaryMs, requestedBy })
    .onConflictDoNothing()
    .returning({ boundaryMs: priceDemands.boundaryMs });
  return inserted.length === 0;
}

export type BoundaryProofRow = typeof boundaryProofs.$inferSelect;
export type BoundaryPriceRow = typeof boundaryPrices.$inferSelect;

/**
 * Everything stored about one pair at some boundaries: the archiver's signed Supra proofs (with where they went on
 * HCS) and PriceGate's on-chain records. The Proof sheet shows both and Verify checks each against Hedera.
 */
export async function boundaryEvidence(
  db: Db,
  net: Network,
  version: string | null,
  asset: Asset,
  boundaryMs: readonly number[],
): Promise<{ archived: BoundaryProofRow[]; recorded: BoundaryPriceRow[] }> {
  if (boundaryMs.length === 0) return { archived: [], recorded: [] };
  const [archived, recorded] = await Promise.all([
    db
      .select()
      .from(boundaryProofs)
      .where(
        and(
          eq(boundaryProofs.net, net),
          eq(boundaryProofs.asset, asset),
          inArray(boundaryProofs.boundaryMs, [...boundaryMs]),
        ),
      ),
    version
      ? db
          .select()
          .from(boundaryPrices)
          .where(
            and(
              eq(boundaryPrices.net, net),
              eq(boundaryPrices.version, version),
              eq(boundaryPrices.asset, asset),
              inArray(boundaryPrices.boundaryMs, [...boundaryMs]),
            ),
          )
      : Promise.resolve([]),
  ]);
  return { archived, recorded };
}
