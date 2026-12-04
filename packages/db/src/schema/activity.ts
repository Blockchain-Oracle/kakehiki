import { index, jsonb, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { amount, createdAt, unixMs, updatedAt } from "./columns";
import { actorEnum, flowStateEnum, netEnum, surfaceEnum } from "./enums";

/**
 * Every consequential action as one row through the shared money state machine: written as `sending`
 * with the client reference and the Hedera transaction ID before submitting, then settled; the
 * reconciler resolves `unknown` rows by transaction ID on the mirror node (flows/00-shared-money-flow.md).
 */
export const activity = pgTable(
  "activity",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    clientRef: text("client_ref").notNull(),
    account: text().notNull(),
    actor: actorEnum().notNull(),
    agentId: uuid("agent_id"),
    surface: surfaceEnum().notNull(),
    action: text().notNull(),
    state: flowStateEnum().notNull(),
    txId: text("tx_id"),
    token: text(),
    amount: amount("amount"),
    objectRef: text("object_ref"),
    detail: jsonb().$type<Record<string, unknown>>().default({}).notNull(),
    failure: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("activity_client_ref_idx").on(t.clientRef),
    index("activity_account_idx").on(t.net, t.account, t.createdAt),
    index("activity_state_idx").on(t.state),
    index("activity_tx_idx").on(t.net, t.txId),
  ],
);

/** How far the indexer has read each source (contract logs, mirror node topics). */
export const indexerCursors = pgTable(
  "indexer_cursors",
  {
    net: netEnum().notNull(),
    source: text().notNull(),
    lastTimestampMs: unixMs("last_timestamp_ms").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.net, t.source] })],
);
