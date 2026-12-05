import { type Asset, type Cadence, currentDeployment, type Network, PRICE_RULES } from "@kakehiki/core";
import {
  type CallRow,
  houseAddress,
  latestCalls,
  pricePointsSince,
  roundsStarting,
  type Strike,
  strikesAt,
} from "@kakehiki/db";
import { previousWindow, SERIES, type StrikeView, type Window, windowsAt } from "@/markets/model";
import { db } from "./db";
import { type LivePoint, type LiveStatus, liveHub, toDollars } from "./live-hub";

/** A round on the board: its window, what the chain knows of it, and its opening price as best known. */
export interface BoardRound extends Window {
  idx: number | null;
  status: "open" | "settled" | "voided" | null;
  positionCount: number;
  upWon: boolean | null;
  strike: StrikeView | null;
  /** Ended rounds: the closing price as best known. */
  close: StrikeView | null;
}

export interface BoardSeries {
  asset: Asset;
  cadence: Cadence;
  previous: BoardRound;
  live: BoardRound;
  next: BoardRound;
}

export interface Board {
  net: Network;
  /** The deployment trades run on; null where the market isn't deployed (Mainnet until S09). */
  version: string | null;
  nowMs: number;
  /** Every second since the oldest live round's lead-in began, per asset: the charts' first paint. */
  points: LivePoint[];
  series: BoardSeries[];
  status: LiveStatus | null;
  statusAtMs: number | null;
  /** The latest calls on the market, any owner, newest first. */
  calls: CallRow[];
  /** The House's address (lowercase), to show its face on the live calls it filled. */
  house: string | null;
}

const LATEST_CALLS = 6;
/** Every second for the last five minutes; one every five seconds before that (sparklines need no more). */
const FULL_RES_MS = 5 * 60_000;
const THIN_EVERY_MS = 5_000;

function strikeView(s: Strike | undefined): StrikeView | null {
  if (!s) return null;
  return {
    price: toDollars(s.price, s.decimals),
    observedMs: s.observedMs,
    source: s.source,
    recordedAtMs: s.recordedAtMs,
  };
}

/**
 * Everything the Markets page and a series page need to draw before the stream connects: each series' previous, live
 * and next round with their prices to beat, the recent seconds, the status row and the latest calls.
 */
export async function readBoard(net: Network, nowMs = Date.now()): Promise<Board> {
  const database = db();
  const version = currentDeployment(net)?.version ?? null;
  const windows = SERIES.map(({ asset, cadence }) => ({
    asset,
    cadence,
    previous: previousWindow(cadence, nowMs),
    ...windowsAt(cadence, nowMs),
  }));
  // A chart shows a quarter of its round before the open (its lead-in), so a fresh round is never empty.
  const oldest = Math.min(...windows.map((w) => w.live.startMs - (w.live.endMs - w.live.startMs) / 4));
  const boundaries = windows.flatMap((w) => [
    { asset: w.asset, boundaryMs: w.previous.startMs },
    { asset: w.asset, boundaryMs: w.live.startMs },
  ]);
  const starts = [...new Set(windows.flatMap((w) => [w.previous.startMs, w.live.startMs, w.next.startMs]))];

  const [rows, strikes, roundRows, status, calls, house] = await Promise.all([
    pricePointsSince(database, net, oldest - PRICE_RULES.windowMs),
    strikesAt(database, net, version, boundaries, PRICE_RULES.windowMs),
    version ? roundsStarting(database, net, version, starts) : Promise.resolve([]),
    liveHub().status(net),
    version ? latestCalls(database, net, version, LATEST_CALLS) : Promise.resolve([]),
    version ? houseAddress(database, net, version) : Promise.resolve(null),
  ]);
  const strikeOf = new Map(strikes.map((s) => [`${s.asset}:${s.boundaryMs}`, s]));
  const roundOf = new Map(roundRows.map((r) => [`${r.asset}:${r.cadence}:${r.startMs}`, r]));

  const round = (asset: Asset, cadence: Cadence, w: Window, withClose: boolean): BoardRound => {
    const r = roundOf.get(`${asset}:${cadence}:${w.startMs}`);
    return {
      ...w,
      idx: r?.idx ?? null,
      status: r?.status ?? null,
      positionCount: r?.positionCount ?? 0,
      upWon: r?.upWon ?? null,
      strike: strikeView(strikeOf.get(`${asset}:${w.startMs}`)),
      close: withClose ? strikeView(strikeOf.get(`${asset}:${w.endMs}`)) : null,
    };
  };

  return {
    net,
    version,
    nowMs,
    points: rows
      .filter((r) => r.ms >= nowMs - FULL_RES_MS || r.ms % THIN_EVERY_MS < 1_000)
      .map((r) => [r.asset, r.ms, toDollars(r.price, r.decimals)]),
    series: windows.map((w) => ({
      asset: w.asset,
      cadence: w.cadence,
      previous: round(w.asset, w.cadence, w.previous, true),
      live: round(w.asset, w.cadence, w.live, false),
      next: round(w.asset, w.cadence, w.next, false),
    })),
    status: status?.status ?? null,
    statusAtMs: status?.atMs ?? null,
    calls,
    house,
  };
}
