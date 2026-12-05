/** The chart's history: candles at a chosen interval, and the live seconds folded into the newest one. */

export const HISTORY_INTERVALS = { "1m": 60_000, "5m": 300_000, "1h": 3_600_000, "1d": 86_400_000 } as const;
export type HistoryInterval = keyof typeof HISTORY_INTERVALS;
export const INTERVAL_NAMES = Object.keys(HISTORY_INTERVALS) as HistoryInterval[];

/** One candle: its start (ms), open, high, low, close in dollars. */
export type Bar = [ms: number, open: number, high: number, low: number, close: number];

export const isInterval = (value: string | null): value is HistoryInterval =>
  value !== null && value in HISTORY_INTERVALS;

/**
 * Folds seconds into candles of `bucketMs`, in place: a second inside the newest candle moves its high, low and close;
 * a later one starts a new candle. Seconds older than the newest candle are history already counted.
 */
export function foldSeconds(
  bars: Bar[],
  bucketMs: number,
  ms: readonly number[],
  price: readonly number[],
  from = 0,
): void {
  for (let i = from; i < ms.length; i += 1) {
    const at = ms[i] as number;
    const value = price[i] as number;
    const start = Math.floor(at / bucketMs) * bucketMs;
    const last = bars.at(-1);
    if (!last || start > last[0]) bars.push([start, value, value, value, value]);
    else if (start === last[0]) {
      last[2] = Math.max(last[2], value);
      last[3] = Math.min(last[3], value);
      last[4] = value;
    }
  }
}
