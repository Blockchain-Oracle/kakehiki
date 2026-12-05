import { type Condition, condition, type Network } from "@kakehiki/core";
import type { Clock } from "@/clock/clock";
import { MARKETS } from "@/copy/web";
import type { LiveStatus } from "@/server/live-hub";
import { formatCents, formatCountdown } from "./format";
import { ASSET_SLUG, finalAt, type StopId } from "./model";
import type { SeriesNow } from "./series-now";

const DAY_MS = 86_400_000;

/** A series' stop as the graph says it, with this second's numbers filled in. */
export function stopCondition(
  stop: StopId,
  net: Network,
  series: SeriesNow,
  status: LiveStatus | null,
  nowMs: number,
  clock: Clock,
): Condition {
  switch (stop) {
    case "network-not-live":
    case "maintenance":
    case "house-holding":
      return condition(stop, net);
    case "oracle-stale": {
      const fromPage = series.spotMs === null ? null : nowMs - series.spotMs;
      const ageMs = fromPage ?? status?.assets[series.asset].supra?.ageMs ?? 0;
      return condition("oracle-stale", net, { age: Math.max(1, Math.round(ageMs / 1000)) });
    }
    case "oracle-diverged":
      return condition("oracle-diverged", net, {
        bps: status?.assets[series.asset].deviationBps ?? "over 100",
      });
    case "house-paused": {
      const anchor = status?.vault?.anchorAtMs;
      return condition("house-paused", net, { time: anchor ? clock.clock(anchor + DAY_MS) : "tomorrow" });
    }
    case "house-at-limit":
      return condition("house-at-limit", net, { mmss: formatCountdown(series.live.endMs - nowMs) });
  }
}

/**
 * Why a series' buttons can't buy right now: its stop, or the ten seconds before a boundary when the live round has
 * closed and the next one has too. Null when a call can go in.
 */
export function blocked(
  series: SeriesNow,
  net: Network,
  status: LiveStatus | null,
  nowMs: number,
  clock: Clock,
): Condition | null {
  if (series.stop) return stopCondition(series.stop, net, series, status, nowMs, clock);
  if (series.lane.lane === "next" && nowMs >= series.lane.closesAtMs) {
    return condition("round-next-closed", net, {
      time: clock.clock(series.next.startMs),
      nextTime: clock.clock(series.next.endMs),
      asset: ASSET_SLUG[series.asset],
      cadence: series.cadence,
    });
  }
  return null;
}

/** Roughly when the live lane opens: once the opening price is final, or about 35 s in while it isn't recorded yet. */
const LIVE_OPENS_ABOUT_MS = 35_000;

/** The quiet line under a series' buttons: what they buy, and what comes next. */
export function laneLine(series: SeriesNow, nowMs: number, clock: Clock): string {
  const next = clock.clock(series.next.startMs);
  if (series.lane.lane === "live") {
    const q = series.nextQuote;
    return q
      ? `${MARKETS.nextRound(next)} · ${MARKETS.up} ${formatCents(q.up.price)} · ${MARKETS.down} ${formatCents(q.down.price)}`
      : MARKETS.nextRound(next);
  }
  if (series.lane.live === "closed") return `${MARKETS.forRound(next)} · ${MARKETS.liveClosed}`;
  const final = finalAt(series.live.strike);
  // A round with calls has its opening price recorded by the keeper; an untraded one only when someone asks.
  const recordsItself = (series.live.round?.positionCount ?? 0) > 0;
  if (final === null && !recordsItself) return `${MARKETS.forRound(next)} · ${MARKETS.liveOnRequest}`;
  const opens = final ?? series.live.startMs + LIVE_OPENS_ABOUT_MS;
  const s = Math.ceil((opens - nowMs) / 1000);
  return `${MARKETS.forRound(next)} · ${s > 0 ? MARKETS.liveOpensIn(s) : MARKETS.liveOpensSoon}`;
}
