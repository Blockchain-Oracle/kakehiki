import { pgTable, primaryKey, smallint, text } from "drizzle-orm/pg-core";
import { scaledPrice, unixMs } from "./columns";
import { assetEnum, netEnum } from "./enums";

/** One row per asset per oracle second per network, written by the poller (≈ 518k rows a day). */
export const prices = pgTable(
  "prices",
  {
    net: netEnum().notNull(),
    asset: assetEnum().notNull(),
    observedMs: unixMs("observed_ms").notNull(),
    price: scaledPrice("price").notNull(),
    decimals: smallint().notNull(),
    round: unixMs("round").notNull(),
    receivedMs: unixMs("received_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.net, t.asset, t.observedMs] })],
);

/** Coinbase 1-minute candles for chart history (network-independent). */
export const candles = pgTable(
  "candles",
  {
    asset: assetEnum().notNull(),
    minuteMs: unixMs("minute_ms").notNull(),
    open: text().notNull(),
    high: text().notNull(),
    low: text().notNull(),
    close: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.asset, t.minuteMs] })],
);
