import {
  ASSETS,
  type Asset,
  CADENCES,
  type Cadence,
  HALF_STEP_USD,
  MARKET,
  PRICE_RULES,
  quote,
  type RoundBookStatus,
} from "@kakehiki/core";
import type { LiveStatus } from "@/server/live-hub";

/**
 * The market's rules as a page works them out: which rounds are open, which lane takes a call now, and the price of
 * each side, from the clock, the status row and a round's book. Pure, so the server and every page agree.
 */

export const SERIES: readonly { asset: Asset; cadence: Cadence }[] = (
  Object.keys(CADENCES) as Cadence[]
).flatMap((cadence) => ASSETS.map((asset) => ({ asset, cadence })));

export const ASSET_SLUG: Record<Asset, string> = { BTC: "btc", ETH: "eth", HBAR: "hbar" };
export const seriesHref = (asset: Asset, cadence: Cadence) => `/markets/${ASSET_SLUG[asset]}/${cadence}`;

export function parseSeries(asset: string, cadence: string): { asset: Asset; cadence: Cadence } | null {
  const a = ASSETS.find((x) => ASSET_SLUG[x] === asset.toLowerCase());
  const c = (Object.keys(CADENCES) as Cadence[]).find((x) => x === cadence);
  return a && c ? { asset: a, cadence: c } : null;
}

export interface Window {
  startMs: number;
  endMs: number;
}

/** The running round and the one after it, on the UTC clock (D2). */
export function windowsAt(cadence: Cadence, nowMs: number): { live: Window; next: Window } {
  const len = CADENCES[cadence] * 1000;
  const start = Math.floor(nowMs / len) * len;
  return {
    live: { startMs: start, endMs: start + len },
    next: { startMs: start + len, endMs: start + 2 * len },
  };
}

/** The round that ended last (waiting for its closing price, settling, or done). */
export function previousWindow(cadence: Cadence, nowMs: number): Window {
  const { live } = windowsAt(cadence, nowMs);
  const len = CADENCES[cadence] * 1000;
  return { startMs: live.startMs - len, endMs: live.startMs };
}

/** A round's opening price as the page knows it, and whether the chain has it final (the live lane's gate, D36). */
export interface StrikeView {
  price: number;
  observedMs: number;
  source: "chain" | "archive" | "poller" | "stream";
  /** On chain: when it was recorded; final 30 s later. */
  recordedAtMs: number | null;
}

export const finalAt = (strike: StrikeView | null): number | null =>
  strike?.recordedAtMs != null ? strike.recordedAtMs + PRICE_RULES.finalAfterS * 1000 : null;

/** Which lane a ticket on this series can use right now, and why the live one can't when it can't. */
export type LaneState =
  | { lane: "live"; closesAtMs: number }
  | { lane: "next"; closesAtMs: number; live: "not-open" | "closed" };

export function laneAt(cadence: Cadence, nowMs: number, strike: StrikeView | null): LaneState {
  const { live, next } = windowsAt(cadence, nowMs);
  const liveCloses = live.endMs - MARKET.liveLaneCloseBeforeEndS * 1000;
  const nextCloses = next.startMs - MARKET.nextLaneCloseBeforeStartS * 1000;
  const final = finalAt(strike);
  if (nowMs >= liveCloses) return { lane: "next", closesAtMs: nextCloses, live: "closed" };
  if (final !== null && nowMs >= final) return { lane: "live", closesAtMs: liveCloses };
  return { lane: "next", closesAtMs: nextCloses, live: "not-open" };
}

const WAD = 1e18;
const USDC = 1e6;

function bookOf(book: RoundBookStatus | undefined): quote.Book {
  if (!book) return quote.EMPTY_BOOK;
  return {
    payUp: Number(book.payUp) / USDC,
    payDown: Number(book.payDown) / USDC,
    pendUp: Number(book.pendUp) / USDC,
    pendDown: Number(book.pendDown) / USDC,
    stakesIn: Number(book.stakesIn) / USDC,
    paidOut: Number(book.paidOut) / USDC,
  };
}

export interface SideQuote {
  /** Price per $1 share, 0.05–0.95. */
  price: number;
  /** "pays 1.90×". */
  pays: number;
  /** What the House can still pay out on this side in this round, in dollars. */
  room: number;
}

export interface SeriesQuote {
  up: SideQuote;
  down: SideQuote;
  /** The spread in the price, per share (the live lane's includes the oracle-lag widening). */
  spread: number;
  /** Fair Up (live lane), for "61% chance". */
  fairUp: number;
}

/**
 * Both sides' prices on a lane, as the contract prices them: the next lane at one half plus the tie tilt, the live
 * lane from the oracle against the opening price with σ and τ (D38), each with the House's spread and the book's skew.
 * Null while the status or (live) the price isn't known.
 */
export function quoteFor(input: {
  status: LiveStatus | null;
  asset: Asset;
  cadence: Cadence;
  lane: "live" | "next";
  book: RoundBookStatus | undefined;
  spot: number | null;
  strike: number | null;
  tauS: number;
}): SeriesQuote | null {
  const a = input.status?.assets[input.asset];
  const vault = input.status?.vault;
  if (!a || !vault || a.spread === null || a.skew === null) return null;
  const spread = Number(a.spread) / WAD;
  const ceiling = Number(a.skew) / WAD;
  const perSide = Number(vault.limits.perSide) / USDC;
  const book = bookOf(input.book);
  const side = (up: boolean, price: number): SideQuote => ({
    price,
    pays: quote.paysMultiple(price),
    room: quote.sideRoom(book, up, perSide),
  });
  if (input.lane === "next") {
    const tilt = Number(a.tilt[String(CADENCES[input.cadence])] ?? 0) / WAD;
    const up = quote.nextAsk({ up: true, tilt, spread, skew: quote.bookSkew(book, true, perSide, ceiling) });
    const down = quote.nextAsk({
      up: false,
      tilt,
      spread,
      skew: quote.bookSkew(book, false, perSide, ceiling),
    });
    return { up: side(true, up), down: side(false, down), spread, fairUp: 0.5 + tilt };
  }
  if (input.spot === null || input.strike === null || a.sigmaBps === null || input.tauS <= 0) return null;
  const common = {
    spot: input.spot,
    strike: input.strike,
    halfStep: HALF_STEP_USD[input.asset],
    sigma: a.sigmaBps / 10_000,
    tauSeconds: input.tauS,
    spread,
  };
  const up = quote.liveAsk({ ...common, up: true, skew: quote.bookSkew(book, true, perSide, ceiling) });
  const down = quote.liveAsk({ ...common, up: false, skew: quote.bookSkew(book, false, perSide, ceiling) });
  return { up: side(true, up.price), down: side(false, down.price), spread: up.spread, fairUp: up.fairUp };
}

/** Why nobody can call this series right now, as the graph's condition id, or null when it takes calls. */
export type StopId =
  | "network-not-live"
  | "maintenance"
  | "oracle-stale"
  | "oracle-diverged"
  | "house-paused"
  | "house-holding"
  | "house-at-limit";

/**
 * How old the newest second may be before the page calls the oracle paused: the worker's breaker is 5 s on its own
 * clock, and a second reaches the page 1–2 s after Supra stamps it.
 */
const ORACLE_STALE_MS = 8_000;

export function stopOf(input: {
  live: boolean;
  status: LiveStatus | null;
  asset: Asset;
  nowMs: number;
  priceMs: number | null;
  /** The page's stream is delivering: a late second then means the oracle is late, not our connection. */
  streaming: boolean;
}): StopId | null {
  if (!input.live) return "network-not-live";
  const a = input.status?.assets[input.asset];
  const v = input.status?.vault;
  if (v?.paused || a?.paused) return "maintenance";
  const late = input.priceMs === null || input.nowMs - input.priceMs > ORACLE_STALE_MS;
  // Without the stream the page can't tell a late oracle from its own gap, so it goes by the worker's breaker.
  if (input.streaming ? late : a?.breakers.oracleStale) return "oracle-stale";
  if (a?.breakers.chainlinkDiverged) return "oracle-diverged";
  if (v?.breakers.drawdown24h || v?.breakers.underPrincipalFloor) return "house-paused";
  if (v?.houseHold) return "house-holding";
  if (v?.breakers.unseeded) return "house-at-limit";
  return null;
}
