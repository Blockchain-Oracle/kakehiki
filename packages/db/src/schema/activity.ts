import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { amount, createdAt, updatedAt } from "./columns";
import { actorEnum, flowStateEnum, netEnum, surfaceEnum } from "./enums";

/**
 * Every consequential action as one row through the shared money state machine: written as `sending`
 * with the client reference and the Hedera transaction ID before submitting, then settled; the
 * reconciler resolves `unknown` rows by transaction ID on the mirror node (flows/00-shared-money-flow.md).
 * `detail.sentAt` is when the wallet answered (Unix seconds); `detail.evm` the EVM call as put to the wallet.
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
    /** A hash of the browser that wrote the row (its random ID); null for the worker's own rows. */
    browser: text(),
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
    // One open action per object in a browser: a second tab, or a second click, can't send while the first is
    // unsettled. Per browser, so nobody else can hold an account's lock by writing rows for it.
    uniqueIndex("activity_open_object_idx")
      .on(t.net, t.account, t.objectRef, t.browser)
      .where(sql`state in ('sending', 'accepted', 'unknown')`),
    index("activity_account_idx").on(t.net, t.account, t.createdAt),
    index("activity_state_idx").on(t.state),
    index("activity_tx_idx").on(t.net, t.txId),
  ],
);
