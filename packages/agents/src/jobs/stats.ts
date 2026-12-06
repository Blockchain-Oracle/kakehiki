import { z } from "zod";

/**
 * HBAR's last weeks by the hour, from Coinbase Exchange's public candles (keyless, up to 300 a request): what Smart DCA
 * sizes by (the 7-day average, the last day's volatility against the week's) and the Order manager moves by.
 */
const CANDLES_URL = "https://api.exchange.coinbase.com/products/HBAR-USD/candles?granularity=3600";
const candleSchema = z.array(
  z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]),
);

export interface HbarStats {
  /** The last hourly close. */
  lastClose: number;
  /** Mean of the last `days` × 24 hourly closes. */
  average: number;
  averageDays: number;
  /** Standard deviation of hourly log returns: the last 24 h, and the whole window. */
  vol24h: number;
  volWindow: number;
  /** Price change over the last hour and the last 24 h, in basis points. */
  move1hBps: number;
  move24hBps: number;
  candles: number;
  atMs: number;
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
}

/** Stats from closes oldest first (pure: the tests and the worker share it). */
export function statsFromCloses(closes: number[], days: number, atMs: number): HbarStats {
  const window = closes.slice(-days * 24);
  const returns = window.slice(1).map((c, i) => Math.log(c / (window[i] as number)));
  const last = window.at(-1) ?? 0;
  const hourAgo = window.at(-2) ?? last;
  const dayAgo = window.at(-25) ?? window[0] ?? last;
  return {
    lastClose: last,
    average: window.reduce((a, b) => a + b, 0) / Math.max(1, window.length),
    averageDays: days,
    vol24h: stdev(returns.slice(-24)),
    volWindow: stdev(returns),
    move1hBps: hourAgo ? Math.round(((last - hourAgo) / hourAgo) * 10_000) : 0,
    move24hBps: dayAgo ? Math.round(((last - dayAgo) / dayAgo) * 10_000) : 0,
    candles: window.length,
    atMs,
  };
}

let cached: { atMs: number; stats: HbarStats; days: number } | null = null;

/** The stats, fetched at most every 5 minutes. */
export async function hbarStats(days = 7, nowMs = Date.now()): Promise<HbarStats> {
  if (cached && cached.days === days && nowMs - cached.atMs < 300_000) return cached.stats;
  const res = await fetch(CANDLES_URL, {
    headers: { "user-agent": "kakehiki-agents", accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HBAR candles: HTTP ${res.status}`);
  // Newest first: [time, low, high, open, close, volume].
  const rows = candleSchema.parse(await res.json());
  const closes = rows.map((r) => r[4]).reverse();
  if (closes.length < 48) throw new Error(`HBAR candles: only ${closes.length} hours`);
  const stats = statsFromCloses(closes, days, nowMs);
  cached = { atMs: nowMs, stats, days };
  return stats;
}
