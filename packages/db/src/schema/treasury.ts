import type { CancelBy, ProposalMove, ProposalSignature, TreasuryOwner } from "@kakehiki/core";
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "./columns";
import { netEnum } from "./enums";

export const proposalStateEnum = pgEnum("proposal_state", [
  "waiting",
  "executed",
  "failed",
  "expired",
  "cancelled",
]);

/**
 * A treasury: a native account whose key is its owners' threshold (flows/defi-jobs.md §4). Listed only after the
 * mirror node shows the created account's key is exactly these owners at this threshold.
 */
export const treasuries = pgTable(
  "treasuries",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    accountId: text("account_id").notNull(),
    name: text().notNull(),
    /** Each seat's account and the key it held when it was added. */
    owners: jsonb().$type<TreasuryOwner[]>().notNull(),
    threshold: integer().notNull(),
    cancelBy: text("cancel_by").$type<CancelBy>().notNull(),
    createdBy: text("created_by").notNull(),
    createTx: text("create_tx").notNull(),
    /** Its Treasury agent, once one is published for it. */
    agentId: uuid("agent_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("treasuries_account_idx").on(t.net, t.accountId)],
);

/**
 * A proposal: one schedule on Hedera. Its move is decoded from the schedule's own body; its state and signatures are
 * read back from the mirror node, and only final states are kept here for good.
 */
export const treasuryProposals = pgTable(
  "treasury_proposals",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    treasuryId: uuid("treasury_id").notNull(),
    scheduleId: text("schedule_id").notNull(),
    move: jsonb().$type<ProposalMove>().notNull(),
    memo: text().notNull().default(""),
    /** The account that paid for and signed the `ScheduleCreate`. */
    proposedBy: text("proposed_by").notNull(),
    /** When an agent proposed it: the agent and its decision's number (`/agents/<id>/decisions/<n>`). */
    agentId: uuid("agent_id"),
    decisionSeq: integer("decision_seq"),
    createTx: text("create_tx").notNull(),
    /** The quote a swap's minimum was fixed at (dollars per HBAR) and when. */
    quote: jsonb().$type<{ usdPerHbar: number; atMs: number } | null>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    state: proposalStateEnum().notNull().default("waiting"),
    /** Owners who have signed, as the mirror last showed them. */
    signers: jsonb().$type<ProposalSignature[]>().notNull().default([]),
    executedAt: timestamp("executed_at", { withTimezone: true }),
    /** The scheduled transaction's own consensus timestamp and result. */
    executedTs: text("executed_ts"),
    result: text(),
    /** An owner's ask that the app cancel it, and who finally did. */
    cancelAskedBy: text("cancel_asked_by"),
    cancelledBy: text("cancelled_by"),
    cancelTx: text("cancel_tx"),
    /** The agent wrote what became of it (its execution record), so it isn't written twice. */
    agentLogged: integer("agent_logged").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("treasury_proposals_schedule_idx").on(t.net, t.scheduleId),
    index("treasury_proposals_treasury_idx").on(t.treasuryId, t.state),
  ],
);
