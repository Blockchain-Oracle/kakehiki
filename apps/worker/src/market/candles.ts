import { ASSETS, type Asset, COINBASE_PRODUCTS } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { sql } from "drizzle-orm";
import { z } from "zod";

const API = "https://api.exchange.coinbase.com";
const MINUTE_MS = 60_000;
/** Coinbase returns at most 300 candles per request. */
const PER_REQUEST = 300;
const BACKFILL_MS = 24 * 60 * MINUTE_MS;
const REFRESH_MS = 10 * MINUTE_MS;
const EVERY_MS = MINUTE_MS;

/** [time (s), low, high, open, close, volume], newest first. */
const candlesSchema = z.array(
  z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]),
);

/**
 * Coinbase 1-minute candles for every asset, so a chart opens with a day of history instead of blank (research/02
 * §5). A day is backfilled at start; then the last ten minutes are refreshed every minute (the newest candle moves).
 * Candles are display history only: rounds settle on Supra proofs alone.
 */
export function startCandles(db: Db): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const fetchRange = async (asset: Asset, fromMs: number, toMs: number) => {
    const url =
      `${API}/products/${COINBASE_PRODUCTS[asset]}/candles?granularity=60` +
      `&start=${new Date(fromMs).toISOString()}&end=${new Date(toMs).toISOString()}`;
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "kakehiki-worker" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Coinbase candles ${asset}: HTTP ${response.status}`);
    const rows = candlesSchema.parse(await response.json());
    if (rows.length === 0) return 0;
    await db
      .insert(schema.candles)
      .values(
        rows.map(([time, low, high, open, close]) => ({
          asset,
          minuteMs: time * 1000,
          open: String(open),
          high: String(high),
          low: String(low),
          close: String(close),
        })),
      )
      .onConflictDoUpdate({
        target: [schema.candles.asset, schema.candles.minuteMs],
        set: {
          open: sql`excluded.open`,
          high: sql`excluded.high`,
          low: sql`excluded.low`,
          close: sql`excluded.close`,
        },
      });
    return rows.length;
  };

  const backfill = async () => {
    const end = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;
    for (const asset of ASSETS) {
      let stored = 0;
      for (let to = end; to > end - BACKFILL_MS; to -= PER_REQUEST * MINUTE_MS) {
        stored += await fetchRange(asset, Math.max(to - PER_REQUEST * MINUTE_MS, end - BACKFILL_MS), to);
      }
      console.log(`[candles] ${asset}: ${stored} one-minute candles backfilled`);
    }
  };

  const refresh = async () => {
    if (stopped) return;
    try {
      const now = Date.now();
      for (const asset of ASSETS) await fetchRange(asset, now - REFRESH_MS, now);
    } catch (error) {
      console.error("[candles]", error instanceof Error ? error.message : error);
    }
    if (!stopped) timer = setTimeout(refresh, EVERY_MS);
  };

  void backfill()
    .catch((error) => console.error("[candles] backfill:", error instanceof Error ? error.message : error))
    .finally(() => {
      if (!stopped) timer = setTimeout(refresh, EVERY_MS);
    });

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
