import {
  type Asset,
  CADENCES,
  type Cadence,
  currentDeployment,
  type Network,
  PRICE_RULES,
} from "@kakehiki/core";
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
import { withOwnerIds } from "./names";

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
    version
      ? latestCalls(database, net, version, LATEST_CALLS).then((c) => withOwnerIds(net, c))
      : Promise.resolve([]),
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

/** A finished round of a series: its prices, and what the chain did with it when anyone traded it. */
export interface PastRound extends Window {
  open: StrikeView | null;
  close: StrikeView | null;
  /** On chain only when someone called it. */
  idx: number | null;
  status: "open" | "settled" | "voided" | null;
  upWon: boolean | null;
  positionCount: number;
  /** The settle (or void) transaction. */
  finishedTx: string | null;
}

export interface SeriesPage {
  rounds: PastRound[];
  /** The cursor for the next (older) page: the end of the oldest round shown; null when there's nothing older. */
  before: number | null;
}

export const PAST_PAGE = 20;
const SERIES_CALLS = 20;

/**
 * A series' finished rounds, newest first, 20 a page, from the clock rather than the chain: every round has its
 * opening and closing price (on chain when someone traded it, else the archiver's signed proof), so a quiet hour still
 * shows its results. Rounds before the first recorded price are left out, and paging stops there.
 */
export async function readPast(
  net: Network,
  asset: Asset,
  cadence: Cadence,
  beforeMs: number,
  limit = PAST_PAGE,
): Promise<SeriesPage> {
  const database = db();
  const version = currentDeployment(net)?.version ?? null;
  const len = CADENCES[cadence] * 1000;
  const lastEnd = Math.floor(beforeMs / len) * len;
  const windows: Window[] = Array.from({ length: limit }, (_, i) => ({
    startMs: lastEnd - (i + 1) * len,
    endMs: lastEnd - i * len,
  }));
  const boundaries = [lastEnd, ...windows.map((w) => w.startMs)].map((boundaryMs) => ({ asset, boundaryMs }));
  const [strikes, roundRows] = await Promise.all([
    strikesAt(database, net, version, boundaries, PRICE_RULES.windowMs),
    version
      ? roundsStarting(
          database,
          net,
          version,
          windows.map((w) => w.startMs),
        )
      : Promise.resolve([]),
  ]);
  const strikeOf = new Map(strikes.map((s) => [s.boundaryMs, s]));
  const roundOf = new Map(
    roundRows.filter((r) => r.asset === asset && r.cadence === cadence).map((r) => [r.startMs, r]),
  );
  const rounds = windows
    .map((w): PastRound => {
      const r = roundOf.get(w.startMs);
      return {
        ...w,
        open: strikeView(strikeOf.get(w.startMs)),
        close: strikeView(strikeOf.get(w.endMs)),
        idx: r?.idx ?? null,
        status: r?.status ?? null,
        upWon: r?.upWon ?? null,
        positionCount: r?.positionCount ?? 0,
        finishedTx: r?.finishedTx ?? null,
      };
    })
    .filter((r) => r.open !== null || r.close !== null || r.idx !== null);
  const oldest = rounds.at(-1);
  return { rounds, before: rounds.length === limit && oldest ? oldest.startMs : null };
}

/** The latest calls on one series, any owner, newest first: the series page's Activity tab. */
export async function readSeriesCalls(net: Network, asset: Asset, cadence: Cadence): Promise<CallRow[]> {
  const version = currentDeployment(net)?.version ?? null;
  if (!version) return [];
  return withOwnerIds(net, await latestCalls(db(), net, version, SERIES_CALLS, { asset, cadence }));
}
