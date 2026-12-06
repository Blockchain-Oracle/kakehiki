import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./columns";
import { netEnum } from "./enums";

/**
 * A developer's key for the outside-agent API and MCP server (A3): made in Settings → Developers by a signed-in owner,
 * scoped to one network, shown once. Only its SHA-256 is kept, with the first characters to tell keys apart.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    /** The owner who made it; drafts are for this account unless the call names another. */
    account: text().notNull(),
    name: text().notNull(),
    /** The key's first characters (`kk_test_ab12`), shown in the list. */
    prefix: text().notNull(),
    /** SHA-256 of the whole key, hex. */
    hash: text().notNull(),
    drafts: integer().notNull().default(0),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("api_keys_hash_idx").on(t.hash), index("api_keys_account_idx").on(t.net, t.account)],
);

/**
 * Every push sent, keyed by its event (and the cool-down window it belongs to, when it has one): a key already here is
 * never sent again, across restarts and both networks (A1: one message per event per cool-down).
 */
export const pushSent = pgTable(
  "push_sent",
  {
    key: text().primaryKey(),
    net: netEnum().notNull(),
    account: text().notNull(),
    kind: text().notNull(),
    devices: integer().notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("push_sent_account_idx").on(t.net, t.account, t.sentAt)],
);
