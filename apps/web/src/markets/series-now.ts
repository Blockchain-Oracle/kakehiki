import { type Asset, bookKey, type Cadence, marketLive, type Network, PRICE_RULES } from "@kakehiki/core";
import { type LiveView, liveStream } from "@/live/stream";
import type { LiveStatus } from "@/server/live-hub";
import type { Board, BoardRound, BoardSeries } from "@/server/market";
import {
  type LaneState,
  laneAt,
  previousWindow,
  quoteFor,
  type SeriesQuote,
  type StopId,
  type StrikeView,
  stopOf,
  type Window,
  windowsAt,
} from "./model";

/** A round as the page sees it this second: its window, what the chain knows of it, and its opening price. */
export interface RoundNow extends Window {
  /** Null until someone opens the round on chain. */
  round: BoardRound | null;
  strike: StrikeView | null;
}

/** One series this second: its three rounds, the price, which lane takes a call, both lanes' prices and any stop. */
export interface SeriesNow {
  asset: Asset;
  cadence: Cadence;
  previous: RoundNow;
  live: RoundNow;
  next: RoundNow;
  spot: number | null;
  spotMs: number | null;
  lane: LaneState;
  /** Prices on the lane that takes a call now. */
  quote: SeriesQuote | null;
  /** The next round's prices (the lane after this one, or the same one when it's already next). */
  nextQuote: SeriesQuote | null;
  stop: StopId | null;
  /** Calls in the live round so far. */
  calls: number;
}

/** The newest second per asset in a board, read once per board. */
const lastCache = new WeakMap<Board, Map<Asset, [number, number]>>();
function boardLast(board: Board, asset: Asset): [ms: number, price: number] | null {
  let map = lastCache.get(board);
  if (!map) {
    map = new Map();
    for (const [a, ms, price] of board.points) {
      const seen = map.get(a);
      if (!seen || ms > seen[0]) map.set(a, [ms, price]);
    }
    lastCache.set(board, map);
  }
  return map.get(asset) ?? null;
}

/** The first second at or after a boundary, inside the oracle's window: a round's opening price before the chain has it. */
function streamStrike(asset: Asset, startMs: number): StrikeView | null {
  const { ms, price } = liveStream().points(asset);
  let lo = 0;
  let hi = ms.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((ms[mid] ?? 0) < startMs) lo = mid + 1;
    else hi = mid;
  }
  const at = ms[lo];
  const value = price[lo];
  if (at === undefined || value === undefined || at >= startMs + PRICE_RULES.windowMs) return null;
  return { price: value, observedMs: at, source: "stream", recordedAtMs: null };
}

/** The freshest status the page has: the stream's when it's on this network and newer, else the board's. */
export function freshStatus(board: Board, view: LiveView): LiveStatus | null {
  if (view.net === board.net && view.status && (view.statusAt ?? 0) >= (board.statusAtMs ?? 0))
    return view.status;
  return board.status;
}

/** Whether the stream is delivering this board's network right now. */
export const streaming = (board: Board, view: LiveView) =>
  view.net === board.net && view.connection === "live";

/** The busiest live round leads; on a tie the first series (BTC 5 min) keeps the spot, so the hero doesn't flicker. */
export function busiest<T extends { calls: number }>(all: readonly T[]): T | undefined {
  return all.reduce<T | undefined>((best, s) => (!best || s.calls > best.calls ? s : best), undefined);
}

export function seriesNow(board: Board, series: BoardSeries, view: LiveView, nowMs: number): SeriesNow {
  const { asset, cadence } = series;
  const net: Network = board.net;
  const known = [series.previous, series.live, series.next];
  const windows = { previous: previousWindow(cadence, nowMs), ...windowsAt(cadence, nowMs) };
  const roundNow = (w: Window): RoundNow => {
    const round = known.find((r) => r.startMs === w.startMs) ?? null;
    return { ...w, round, strike: round?.strike ?? streamStrike(asset, w.startMs) };
  };
  const previous = roundNow(windows.previous);
  const live = roundNow(windows.live);
  const next = roundNow(windows.next);

  // The newest second: the stream's on this network, or the board's.
  const stream = view.net === net ? liveStream().points(asset) : null;
  const streamMs = stream?.ms.at(-1);
  const streamPrice = stream?.price.at(-1);
  const fromBoard = boardLast(board, asset);
  const [spotMs, spot] =
    streamMs !== undefined && streamPrice !== undefined && (!fromBoard || streamMs >= fromBoard[0])
      ? [streamMs, streamPrice]
      : (fromBoard ?? [null, null]);

  const status = freshStatus(board, view);
  const lane = laneAt(cadence, nowMs, live.strike);
  const tauS = (live.endMs - nowMs) / 1000;
  const priced = (on: "live" | "next") =>
    quoteFor({
      status,
      asset,
      cadence,
      lane: on,
      book: status?.books[bookKey(asset, cadence, on === "live" ? live.startMs : next.startMs)],
      spot,
      strike: live.strike?.price ?? null,
      tauS,
    });
  const nextQuote = priced("next");
  return {
    asset,
    cadence,
    previous,
    live,
    next,
    spot,
    spotMs,
    lane,
    quote: lane.lane === "live" ? priced("live") : nextQuote,
    nextQuote,
    stop: stopOf({
      live: marketLive(net),
      status,
      asset,
      nowMs,
      priceMs: spotMs,
      streaming: streaming(board, view),
    }),
    calls: live.round?.positionCount ?? 0,
  };
}
