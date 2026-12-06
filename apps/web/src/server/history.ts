import { type Asset, COINBASE_PRODUCTS } from "@kakehiki/core";
import { candlesBetween } from "@kakehiki/db";
import { z } from "zod";
import { type Bar, HISTORY_INTERVALS, type HistoryInterval } from "@/markets/history";
import { db } from "./db";

const API = "https://api.exchange.coinbase.com";
/** Candles a chart opens with: four hours of minutes, or Coinbase's 300 at the wider intervals. */
const MINUTES_SHOWN = 240;
/** A wider interval's candles are read again after a minute (its newest candle moves; the stream fills it between). */
const CACHE_MS = 60_000;

/** [time (s), low, high, open, close, volume], newest first. */
const candlesSchema = z.array(
  z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]),
);

const cache = new Map<string, { atMs: number; bars: Promise<Bar[]> }>();

async function fromCoinbase(asset: Asset, interval: HistoryInterval): Promise<Bar[]> {
  const granularity = HISTORY_INTERVALS[interval] / 1000;
  const response = await fetch(
    `${API}/products/${COINBASE_PRODUCTS[asset]}/candles?granularity=${granularity}`,
    {
      headers: { accept: "application/json", "user-agent": "kakehiki-web" },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    },
  );
  if (!response.ok) throw new Error(`Coinbase candles ${asset} ${interval}: HTTP ${response.status}`);
  return candlesSchema
    .parse(await response.json())
    .map(([time, low, high, open, close]): Bar => [time * 1000, open, high, low, close])
    .reverse();
}

/**
 * History for a chart: one-minute candles from Kakehiki's own copy (the worker keeps a day of them), wider ones from
 * Coinbase directly, cached for a minute per asset and interval. Display only: rounds settle on Supra proofs.
 */
export async function readHistory(
  asset: Asset,
  interval: HistoryInterval,
  nowMs = Date.now(),
): Promise<Bar[]> {
  if (interval === "1m") {
    const rows = await candlesBetween(db(), asset, nowMs - MINUTES_SHOWN * 60_000, nowMs);
    if (rows.length >= MINUTES_SHOWN / 2) {
      return rows.map((r): Bar => [r.ms, Number(r.open), Number(r.high), Number(r.low), Number(r.close)]);
    }
    // A fresh database: ask Coinbase like the wider intervals do.
  }
  const key = `${asset}:${interval}`;
  const hit = cache.get(key);
  if (hit && nowMs - hit.atMs < CACHE_MS) return hit.bars;
  const bars = fromCoinbase(asset, interval);
  cache.set(key, { atMs: nowMs, bars });
  bars.catch(() => cache.delete(key));
  return bars;
}
