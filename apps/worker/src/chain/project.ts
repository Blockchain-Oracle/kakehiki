import { CADENCES, type Cadence, roundBookAbi } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { publicClient } from "@kakehiki/hedera";
import { and, eq, ne, sql } from "drizzle-orm";
import { zeroAddress } from "viem";
import { assetAt, assetOfPair, type Market } from "../market";
import type { ContractName } from "./indexer";

export type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface DecodedLog {
  contract: ContractName;
  name: string;
  args: Record<string, unknown>;
  consensusTs: string;
  atMs: number;
  logIndex: number;
  txHash: string;
  block: number;
}

const { rounds, positions, requests, boundaryPrices } = schema;

/**
 * The second RoundBook stamped a live request or a sell-back with (`createdAt`, the start of its Hedera block), which
 * its fill window [t + 1 s, t + 3 s) counts from. Read at the block that holds the request: the relay's "latest" can
 * still be a block behind the mirror's logs, and there the request is empty (6 Dec 16:30:58 UTC, request 3 was stored
 * at second 0, so neither the House nor the archiver tried to fill it and the stake came back). A zero still throws,
 * so this page of logs is read again instead of stored wrong.
 */
async function createdAtOf(market: Market, functionName: "requests" | "sells", id: number, block: number) {
  const request = await publicClient(market.network).readContract({
    address: market.contracts.RoundBook.address,
    abi: roundBookAbi,
    functionName,
    args: [BigInt(id)],
    blockNumber: BigInt(block),
  });
  const createdS = Number(request.createdAt);
  if (createdS === 0)
    throw new Error(`RoundBook.${functionName}(${id}) has no createdAt at block ${block} yet`);
  return createdS;
}

const num = (v: unknown) => Number(v as bigint | number);
const big = (v: unknown) => BigInt(v as bigint | number);
const addr = (v: unknown) => (v as string).toLowerCase();
const agentOf = (v: unknown) => (addr(v) === zeroAddress ? null : addr(v));
const side = (up: unknown) => ((up as boolean) ? "up" : "down") as "up" | "down";
const cadenceOf = (seconds: number): Cadence => {
  const found = (Object.keys(CADENCES) as Cadence[]).find((key) => CADENCES[key] === seconds);
  if (!found) throw new Error(`Unknown cadence ${seconds}`);
  return found;
};

/** Applies one event to the tables the keeper and the app read. Called once per event (the indexer dedupes). */
export async function project(tx: DbTx, market: Market, log: DecodedLog): Promise<void> {
  const net = market.network;
  const version = market.version;
  const a = log.args;
  const roundKey = (idx: number) =>
    and(eq(rounds.net, net), eq(rounds.version, version), eq(rounds.idx, idx));
  const positionKey = (id: number) =>
    and(eq(positions.net, net), eq(positions.version, version), eq(positions.id, id));
  const requestKey = (kind: "entry" | "sell", id: number) =>
    and(eq(requests.net, net), eq(requests.version, version), eq(requests.kind, kind), eq(requests.id, id));

  if (log.contract === "PriceGate" && log.name === "PriceRecorded") {
    const asset = assetOfPair(num(a.pair));
    if (!asset) return;
    const row = {
      price: big(a.price),
      decimals: num(a.decimals),
      observedMs: num(a.observedMs),
      replaced: a.replaced as boolean,
      bandChecked: a.bandChecked as boolean,
      txHash: log.txHash,
      recordedAtMs: log.atMs,
    };
    await tx
      .insert(boundaryPrices)
      .values({ net, version, asset, boundaryMs: num(a.boundaryTs) * 1000, ...row })
      .onConflictDoUpdate({
        target: [boundaryPrices.net, boundaryPrices.version, boundaryPrices.asset, boundaryPrices.boundaryMs],
        set: row,
      });
    return;
  }
  if (log.contract !== "RoundBook") return;

  switch (log.name) {
    case "RoundOpened": {
      const startMs = num(a.startTs) * 1000;
      const cadence = num(a.cadence);
      await tx
        .insert(rounds)
        .values({
          net,
          version,
          idx: num(a.round),
          id: (a.id as string).toLowerCase(),
          asset: assetAt(num(a.asset)),
          cadence: cadenceOf(cadence),
          startMs,
          endMs: startMs + cadence * 1000,
          status: "open",
          openedTx: log.txHash,
          openedAtMs: log.atMs,
        })
        .onConflictDoNothing();
      return;
    }
    case "Entered": {
      await tx
        .insert(positions)
        .values({
          net,
          version,
          id: num(a.position),
          roundIdx: num(a.round),
          lane: "next",
          side: side(a.up),
          owner: addr(a.owner),
          agent: agentOf(a.agent),
          stake: big(a.stake),
          payout: big(a.payout),
          price: big(a.price),
          status: "open",
          enteredTx: log.txHash,
          enteredAtMs: log.atMs,
        })
        .onConflictDoNothing();
      await tx
        .update(rounds)
        .set({ positionCount: sql`${rounds.positionCount} + 1` })
        .where(roundKey(num(a.round)));
      return;
    }
    case "EntryRequested": {
      const id = num(a.request);
      const [round] = await tx
        .select({ asset: rounds.asset })
        .from(rounds)
        .where(roundKey(num(a.round)));
      const createdS = await createdAtOf(market, "requests", id, log.block);
      await tx
        .insert(requests)
        .values({
          net,
          version,
          kind: "entry",
          id,
          roundIdx: num(a.round),
          asset: round?.asset ?? "BTC",
          owner: addr(a.owner),
          agent: agentOf(a.agent),
          side: side(a.up),
          stake: big(a.stake),
          maxPrice: big(a.maxPrice),
          reserved: big(a.reserved),
          sigmaBps: num(a.sigmaBps),
          spread: big(a.spread),
          // v2's event has no skew: its entries priced with the fixed 5% ceiling.
          skew: a.skew === undefined ? null : big(a.skew),
          createdS,
          status: "pending",
          requestedTx: log.txHash,
          requestedAtMs: log.atMs,
        })
        .onConflictDoNothing();
      return;
    }
    case "EntryFilled": {
      const requestId = num(a.request);
      const [request] = await tx.select().from(requests).where(requestKey("entry", requestId));
      await tx
        .update(requests)
        .set({
          status: "filled",
          positionId: num(a.position),
          filler: addr(a.filler),
          price: big(a.price),
          payout: big(a.payout),
          cost: big(a.cost),
          refund: big(a.refund),
          observedMs: num(a.observedMs),
          closedTx: log.txHash,
          closedAtMs: log.atMs,
        })
        .where(requestKey("entry", requestId));
      if (!request) return;
      await tx
        .insert(positions)
        .values({
          net,
          version,
          id: num(a.position),
          roundIdx: request.roundIdx,
          requestId,
          lane: "live",
          side: request.side,
          owner: request.owner,
          agent: request.agent,
          stake: big(a.cost),
          payout: big(a.payout),
          price: big(a.price),
          status: "open",
          enteredTx: log.txHash,
          enteredAtMs: log.atMs,
        })
        .onConflictDoNothing();
      await tx
        .update(rounds)
        .set({ positionCount: sql`${rounds.positionCount} + 1` })
        .where(roundKey(request.roundIdx));
      return;
    }
    case "NotFilled": {
      const kind = (a.sell as boolean) ? "sell" : "entry";
      await tx
        .update(requests)
        .set({
          status: "not_filled",
          reason: num(a.reason),
          price: big(a.price),
          observedMs: num(a.observedMs),
          closedTx: log.txHash,
          closedAtMs: log.atMs,
        })
        .where(requestKey(kind, num(a.request)));
      return;
    }
    case "RequestExpired": {
      const kind = (a.sell as boolean) ? "sell" : "entry";
      await tx
        .update(requests)
        .set({ status: "expired", closedTx: log.txHash, closedAtMs: log.atMs })
        .where(requestKey(kind, num(a.request)));
      return;
    }
    case "SellBackRequested": {
      const id = num(a.request);
      const positionId = num(a.position);
      const [position] = await tx.select().from(positions).where(positionKey(positionId));
      if (!position) return;
      const [round] = await tx
        .select({ asset: rounds.asset })
        .from(rounds)
        .where(roundKey(position.roundIdx));
      const createdS = await createdAtOf(market, "sells", id, log.block);
      await tx
        .insert(requests)
        .values({
          net,
          version,
          kind: "sell",
          id,
          roundIdx: position.roundIdx,
          asset: round?.asset ?? "BTC",
          positionId,
          owner: position.owner,
          agent: position.agent,
          side: position.side,
          minProceeds: big(a.minProceeds),
          sigmaBps: num(a.sigmaBps),
          spread: big(a.spread),
          createdS,
          status: "pending",
          requestedTx: log.txHash,
          requestedAtMs: log.atMs,
        })
        .onConflictDoNothing();
      return;
    }
    case "SoldBack": {
      await tx
        .update(requests)
        .set({
          status: "filled",
          filler: null,
          price: big(a.price),
          proceeds: big(a.proceeds),
          observedMs: num(a.observedMs),
          closedTx: log.txHash,
          closedAtMs: log.atMs,
        })
        .where(requestKey("sell", num(a.request)));
      await tx
        .update(positions)
        .set({ status: "sold", paidAmount: big(a.proceeds), paidTx: log.txHash })
        .where(positionKey(num(a.position)));
      return;
    }
    case "RoundSettled": {
      const idx = num(a.round);
      const upWon = a.upWon as boolean;
      await tx
        .update(rounds)
        .set({
          status: "settled",
          upWon,
          startPrice: big(a.startPrice),
          endPrice: big(a.endPrice),
          winnersPaid: big(a.winnersPaid),
          houseResult: big(a.houseResult),
          finishedTx: log.txHash,
          finishedAtMs: log.atMs,
        })
        .where(roundKey(idx));
      // Losers are never paid, so they are done the moment the round settles.
      await tx
        .update(positions)
        .set({ status: "lost" })
        .where(
          and(
            eq(positions.net, net),
            eq(positions.version, version),
            eq(positions.roundIdx, idx),
            eq(positions.status, "open"),
            ne(positions.side, upWon ? "up" : "down"),
          ),
        );
      await markPaidDone(tx, market, idx);
      return;
    }
    case "RoundVoided": {
      const idx = num(a.round);
      await tx
        .update(rounds)
        .set({ status: "voided", refunds: big(a.refunds), finishedTx: log.txHash, finishedAtMs: log.atMs })
        .where(roundKey(idx));
      await markPaidDone(tx, market, idx);
      return;
    }
    case "PositionPaid": {
      const id = num(a.position);
      const code = num(a.code);
      const refund = a.refund as boolean;
      const status = code !== 22 ? "claimable" : refund ? "refunded" : "paid";
      await tx
        .update(positions)
        .set({ status, paidAmount: big(a.amount), payCode: code, paidTx: log.txHash })
        .where(positionKey(id));
      const [position] = await tx
        .select({ roundIdx: positions.roundIdx })
        .from(positions)
        .where(positionKey(id));
      if (position) await markPaidDone(tx, market, position.roundIdx);
      return;
    }
    default:
      return;
  }
}

/** A finished round with no position still open has nothing left for `payRound`. */
async function markPaidDone(tx: DbTx, market: Market, idx: number): Promise<void> {
  await tx.execute(sql`
    update ${rounds} set paid_done = true
    where net = ${market.network} and version = ${market.version} and idx = ${idx} and status <> 'open'
      and not exists (
        select 1 from ${positions}
        where net = ${market.network} and version = ${market.version} and round_idx = ${idx} and status = 'open'
      )`);
}
