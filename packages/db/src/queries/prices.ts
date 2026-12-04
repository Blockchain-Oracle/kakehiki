import type { Asset, Network } from "@kakehiki/core";
import { sql } from "drizzle-orm";
import type { Db } from "../client";
import { prices } from "../schema";

export const PRICES_CHANNEL = "prices";

export interface PriceRow {
  net: Network;
  asset: Asset;
  observedMs: number;
  price: bigint;
  decimals: number;
  round: number;
  receivedMs: number;
}

/**
 * Stores one second's prices and wakes listeners (the web app's event stream) with a small payload.
 * A second already stored is skipped, so a restarted poller never duplicates rows.
 */
export async function savePrices(db: Db, rows: PriceRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const inserted = await db
    .insert(prices)
    .values(rows)
    .onConflictDoNothing()
    .returning({ asset: prices.asset });
  if (inserted.length > 0) {
    const payload = JSON.stringify(
      rows.map((r) => ({
        net: r.net,
        asset: r.asset,
        ms: r.observedMs,
        price: r.price.toString(),
        dec: r.decimals,
      })),
    );
    await db.execute(sql`select pg_notify(${PRICES_CHANNEL}, ${payload})`);
  }
  return inserted.length;
}
