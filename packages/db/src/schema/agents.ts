import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, createdAt, updatedAt } from "./columns";
import {
  accountKindEnum,
  agentKindEnum,
  agentStateEnum,
  autonomyEnum,
  decisionOutcomeEnum,
  flowStateEnum,
  hcsRecordStateEnum,
  netEnum,
} from "./enums";

/** Who acts: a Hedera account we have seen connect (no keys are ever stored for people). */
export const accounts = pgTable(
  "accounts",
  {
    net: netEnum().notNull(),
    accountId: text("account_id").notNull(),
    evmAddress: text("evm_address"),
    kind: accountKindEnum().notNull(),
    fundedAt: timestamp("funded_at", { withTimezone: true }),
    fundingTxId: text("funding_tx_id"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.net, t.accountId] }), index("accounts_evm_idx").on(t.net, t.evmAddress)],
);

/**
 * An agent is its own Hedera account. Its key is generated in the worker and stored only encrypted
 * (XChaCha20-Poly1305 under the worker's master key); it is decrypted only inside the signer (PLAN §2).
 */
export const agents = pgTable(
  "agents",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    ownerAccount: text("owner_account").notNull(),
    kind: agentKindEnum().notNull(),
    name: text().notNull(),
    autonomy: autonomyEnum().notNull(),
    state: agentStateEnum().notNull(),
    isHouse: boolean("is_house").default(false).notNull(),
    copiedFrom: uuid("copied_from"),
    accountId: text("account_id"),
    evmAddress: text("evm_address"),
    keyCiphertext: bytea("key_ciphertext"),
    keyNonce: bytea("key_nonce"),
    decisionTopicId: text("decision_topic_id"),
    profileTopicId: text("profile_topic_id"),
    pictureTopicId: text("picture_topic_id"),
    uaid: text(),
    erc8004Id: text("erc8004_id"),
    limits: jsonb().$type<Record<string, unknown>>().default({}).notNull(),
    settings: jsonb().$type<Record<string, unknown>>().default({}).notNull(),
    publishStep: integer("publish_step").default(0).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("agents_owner_idx").on(t.net, t.ownerAccount),
    index("agents_board_idx").on(t.net, t.kind, t.state),
    uniqueIndex("agents_account_idx").on(t.net, t.accountId),
  ],
);

/**
 * One decision and its execution. Each has two hash-chained HCS records (decision before acting,
 * execution after); `recordHash` chains to the previous decision's hash for the same agent.
 */
export const decisions = pgTable(
  "decisions",
  {
    id: uuid().primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    net: netEnum().notNull(),
    /** The agent's own decision counter, from 1: the `n` in its decision record. */
    n: integer().notNull(),
    outcome: decisionOutcomeEnum().notNull(),
    action: text().notNull(),
    reason: text().notNull(),
    inputs: jsonb().$type<Record<string, unknown>>().default({}).notNull(),
    checks: jsonb().$type<Record<string, unknown>>().default({}).notNull(),
    model: text(),
    memoryHash: text("memory_hash"),
    prevHash: text("prev_hash"),
    recordHash: text("record_hash").notNull(),
    executionHash: text("execution_hash"),
    decisionSeq: integer("decision_seq"),
    executionSeq: integer("execution_seq"),
    executionState: flowStateEnum("execution_state"),
    executionTxId: text("execution_tx_id"),
    /**
     * Every transaction signed for this decision, stored before it is sent, so a decision interrupted mid-way (a
     * restart, a lost receipt) is closed later from these hashes' receipts rather than guessed at.
     */
    sentTxs: text("sent_txs").array().default(sql`'{}'::text[]`).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("decisions_agent_idx").on(t.agentId, t.createdAt),
    uniqueIndex("decisions_hash_idx").on(t.recordHash),
    uniqueIndex("decisions_n_idx").on(t.agentId, t.n),
  ],
);

/**
 * Every record bound for an HCS topic, in the order it chains (`n` per topic), stored before it is sent so a crash
 * can't lose or reorder one. Each keeps the transaction id it was first sent under, so a retry lands at most once;
 * an id too old to resend is looked up on the mirror node first. Nothing is ever dropped from here.
 */
export const hcsRecords = pgTable(
  "hcs_records",
  {
    net: netEnum().notNull(),
    topicId: text("topic_id").notNull(),
    n: integer().notNull(),
    /** The exact bytes posted. */
    body: text().notNull(),
    hash: text().notNull(),
    prev: text(),
    transactionId: text("transaction_id").notNull(),
    state: hcsRecordStateEnum().notNull(),
    sequence: integer(),
    attempts: integer().default(0).notNull(),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.net, t.topicId, t.n] }),
    index("hcs_records_queued_idx").on(t.net, t.state, t.topicId, t.n),
  ],
);
