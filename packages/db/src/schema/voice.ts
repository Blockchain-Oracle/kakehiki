import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt } from "./columns";
import { netEnum } from "./enums";

/**
 * One voice call (flows/voice.md): who was talking (a connected wallet, a test account or a visitor), the Live
 * session it ran on, and how long, for the day's minutes (`voice-daily`). Visitors are kept only as a salted IP hash.
 */
export const voiceCalls = pgTable(
  "voice_calls",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    /** The Live session's id (`client.live.create`). */
    sessionId: text("session_id").notNull(),
    /** The signed-in account, when there is one. */
    account: text(),
    who: text().$type<"wallet" | "test" | "visitor">().notNull(),
    ipHash: text("ip_hash").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    seconds: integer().notNull().default(0),
    /** Why it ended: hung up, silence, the call's time limit, the day's limit, an error. */
    endReason: text("end_reason"),
  },
  (t) => [
    index("voice_calls_account_idx").on(t.net, t.account, t.startedAt),
    index("voice_calls_ip_idx").on(t.ipHash, t.startedAt),
  ],
);

/**
 * The conversation, spoken and typed, kept with the account (deleted by Forget me). A turn that became a card keeps
 * the card; one that ran an action names it.
 */
export const voiceTurns = pgTable(
  "voice_turns",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    account: text().notNull(),
    callId: uuid("call_id"),
    role: text().$type<"user" | "assistant">().notNull(),
    surface: text().$type<"voice" | "text">().notNull(),
    text: text().notNull(),
    /** What the turn was read as (a fact, a card, an action, a question) and what came of it. */
    detail: jsonb().$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("voice_turns_account_idx").on(t.net, t.account, t.createdAt)],
);
