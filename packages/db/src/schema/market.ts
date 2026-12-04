import { index, integer, jsonb, pgTable, primaryKey, smallint, text, uniqueIndex } from "drizzle-orm/pg-core";
import { amount, createdAt, scaledPrice, unixMs, updatedAt } from "./columns";
import {
  assetEnum,
  cadenceEnum,
  laneEnum,
  netEnum,
  positionStateEnum,
  roundStateEnum,
  sideEnum,
} from "./enums";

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

/**
 * Every captured proof at a round boundary, kept so a round can be settled later and checked by anyone
 * (D21: also posted to an HCS topic by the archiver).
 */
export const boundaryProofs = pgTable(
  "boundary_proofs",
  {
    net: netEnum().notNull(),
    boundaryMs: unixMs("boundary_ms").notNull(),
    proof: text().notNull(),
    observations: jsonb()
      .$type<{ pair: number; price: string; decimals: number; timestampMs: number }[]>()
      .notNull(),
    hcsTopicId: text("hcs_topic_id"),
    hcsSequence: integer("hcs_sequence"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.net, t.boundaryMs] })],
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

/** Rounds are virtual on-chain (id = keccak(asset, cadence, start)); a row exists once anything happens in one. */
export const rounds = pgTable(
  "rounds",
  {
    net: netEnum().notNull(),
    id: text().notNull(),
    asset: assetEnum().notNull(),
    cadence: cadenceEnum().notNull(),
    startMs: unixMs("start_ms").notNull(),
    endMs: unixMs("end_ms").notNull(),
    state: roundStateEnum().notNull(),
    startPrice: scaledPrice("start_price"),
    startPriceMs: unixMs("start_price_ms"),
    endPrice: scaledPrice("end_price"),
    endPriceMs: unixMs("end_price_ms"),
    priceDecimals: smallint("price_decimals"),
    result: text().$type<"up" | "down">(),
    settleTxId: text("settle_tx_id"),
    voidTxId: text("void_tx_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.net, t.id] }),
    index("rounds_series_idx").on(t.net, t.asset, t.cadence, t.startMs),
    index("rounds_state_idx").on(t.net, t.state),
  ],
);

/** A call on a round, by a person or an agent; mirrors the contract's position and its money. */
export const positions = pgTable(
  "positions",
  {
    net: netEnum().notNull(),
    id: text().notNull(),
    roundId: text("round_id").notNull(),
    lane: laneEnum().notNull(),
    side: sideEnum().notNull(),
    ownerAccount: text("owner_account").notNull(),
    agentId: text("agent_id"),
    stake: amount("stake").notNull(),
    payout: amount("payout"),
    priceBps: integer("price_bps"),
    state: positionStateEnum().notNull(),
    requestTxId: text("request_tx_id"),
    fillTxId: text("fill_tx_id"),
    settleTxId: text("settle_tx_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.net, t.id] }),
    index("positions_round_idx").on(t.net, t.roundId),
    index("positions_owner_idx").on(t.net, t.ownerAccount, t.createdAt),
    index("positions_agent_idx").on(t.agentId, t.createdAt),
    uniqueIndex("positions_request_tx_idx").on(t.net, t.requestTxId),
  ],
);
