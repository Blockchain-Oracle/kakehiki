import { bigint, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp } from "drizzle-orm/pg-core";
import { bytea, createdAt, scaledPrice, unixMs, updatedAt } from "./columns";
import { assetEnum, netEnum } from "./enums";

/**
 * The archiver's record (D39): per pair, the first Supra observation in each boundary's window [T, T + 5 s], with
 * the full signed proof that carries it. Supra only serves the latest proof, so this is the one copy that lets a
 * price be recorded (or replaced by an earlier one) after the moment has passed. Every boundary, positions or not.
 */
export const boundaryProofs = pgTable(
  "boundary_proofs",
  {
    net: netEnum().notNull(),
    boundaryMs: unixMs("boundary_ms").notNull(),
    asset: assetEnum().notNull(),
    observedMs: unixMs("observed_ms").notNull(),
    price: scaledPrice("price").notNull(),
    decimals: smallint().notNull(),
    proof: bytea().notNull(),
    /** keccak256 of the proof bytes: what goes to HCS for a boundary nobody traded. */
    proofHash: text("proof_hash").notNull(),
    hcsTopicId: text("hcs_topic_id"),
    hcsSequence: bigint("hcs_sequence", { mode: "number" }),
    /** "full" (the proof bytes, for a boundary with positions) or "hash". */
    hcsMode: text("hcs_mode").$type<"full" | "hash">(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.net, t.boundaryMs, t.asset] })],
);

/**
 * A boundary someone needs priced although no round has a position on it yet: the live ticket's "open live
 * entries" on a quiet round. The keeper records it from the archive while it can still be submitted (T + 9.5 min).
 */
export const priceDemands = pgTable(
  "price_demands",
  {
    net: netEnum().notNull(),
    boundaryMs: unixMs("boundary_ms").notNull(),
    requestedBy: text("requested_by").notNull(),
    requestedAt: createdAt(),
    recordedAt: timestamp("recorded_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.net, t.boundaryMs] })],
);

/**
 * The hourly void backstop (D25, D40): a Hedera schedule of `RoundBook.sweep(hour, budget)`, created ahead for each
 * hour whose bucket has rounds, and created again (next attempt) while the bucket isn't done.
 */
export const sweepSchedules = pgTable(
  "sweep_schedules",
  {
    net: netEnum().notNull(),
    version: text().notNull(),
    hour: integer().notNull(),
    attempt: integer().notNull(),
    scheduleId: text("schedule_id").notNull(),
    /** When Hedera runs it (its expiration time, with wait-for-expiry). */
    runsAtMs: unixMs("runs_at_ms").notNull(),
    createdTx: text("created_tx").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.net, t.version, t.hour, t.attempt] })],
);

/**
 * What the app shows about the market's health, one row per network, refreshed every few seconds by the worker:
 * oracle age, Chainlink per asset and the band, the vault's limits and pause flags, and each breaker's state.
 */
export const marketStatus = pgTable("market_status", {
  net: netEnum().primaryKey(),
  version: text(),
  data: jsonb().$type<Record<string, unknown>>().notNull(),
  updatedAt: updatedAt(),
});
