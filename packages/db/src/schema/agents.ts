import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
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
    /** The address the owner signs `AgentPolicy.set` from: the policy is keyed by it (positions name it as owner). */
    ownerEvm: text("owner_evm"),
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
    /** A trading agent's stated chance of being right (A7). */
    chance: doublePrecision(),
    /** The round it called, as `asset:cadence:startTs`, and the position it opened (filled by the runner). */
    roundKey: text("round_key"),
    positionId: text("position_id"),
    /** The next-day grade (A5): what happened against the alternative, written once the round resolves. */
    grade: jsonb().$type<Record<string, unknown> | null>(),
    /** What its thinking cost, dollars (every model call for it). */
    thinkingUsd: numeric("thinking_usd", { precision: 12, scale: 6 }),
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

/** Every model call, with its tokens and dollar cost: summed into each agent's thinking per day (R55, D28). */
export const modelCalls = pgTable(
  "model_calls",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    decisionId: uuid("decision_id"),
    /** `check`, `decide`, `test`, `grade`, `chat`. */
    purpose: text().notNull(),
    model: text().notNull(),
    effort: text(),
    inputTokens: integer("input_tokens").notNull(),
    cachedTokens: integer("cached_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull(),
    ms: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("model_calls_agent_day_idx").on(t.agentId, t.createdAt),
    index("model_calls_day_idx").on(t.createdAt),
  ],
);

export const memoryKindEnum = pgEnum("memory_kind", ["knows", "saw", "learned"]);

/**
 * An agent's memory (flows/agents.md §4): what its owner taught it (knows), what it read and how the gate ruled
 * (saw), and lessons from its grades (learned). Forgetting stamps `forgottenAt`; the snapshot the model sees, and its
 * hash on every decision (`mem`), are built from what is not forgotten.
 */
export const agentMemory = pgTable(
  "agent_memory",
  {
    id: uuid().primaryKey().defaultRandom(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    kind: memoryKindEnum().notNull(),
    text: text().notNull(),
    /** `owner`, `gate`, `grade`. */
    source: text().notNull(),
    decisionId: uuid("decision_id"),
    /** The owner disagreed with a lesson: kept, shown struck, never given to the model. */
    disputed: boolean().default(false).notNull(),
    forgottenAt: timestamp("forgotten_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("agent_memory_agent_idx").on(t.agentId, t.kind, t.createdAt)],
);

export const askStateEnum = pgEnum("ask_state", [
  "waiting",
  "approved",
  "declined",
  "expired",
  "sent",
  "failed",
]);

/** An "Ask me first" agent's proposed action, waiting for its owner (flows/agents.md §3). */
export const agentAsks = pgTable(
  "agent_asks",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    decisionId: uuid("decision_id").notNull(),
    /** What it would send: the call, its round, side, lane and stake. */
    action: jsonb().$type<Record<string, unknown>>().notNull(),
    summary: text().notNull(),
    state: askStateEnum().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /** The surface it was answered on: web, push, voice, api. */
    decidedOn: text("decided_on"),
    /** The decision that carried it out (approved) or recorded the answer. */
    resultDecisionId: uuid("result_decision_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("agent_asks_agent_idx").on(t.agentId, t.state, t.createdAt)],
);

/** Headlines read from the keyless RSS set, one row per link; an agent's decision names the ones it read. */
export const newsItems = pgTable(
  "news_items",
  {
    /** SHA-256 of the link. */
    id: text().primaryKey(),
    source: text().notNull(),
    title: text().notNull(),
    link: text().notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
    assets: text().array().default(sql`'{}'::text[]`).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("news_items_published_idx").on(t.publishedAt)],
);

/** A browser's web-push subscription for an account's asks and alerts (A1). */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    account: text().notNull(),
    endpoint: text().notNull(),
    keys: jsonb().$type<{ p256dh: string; auth: string }>().notNull(),
    /** The kinds this device gets (Settings → Notifications); round results are off until switched on. */
    kinds: text().array().default(sql`'{asks,blocked,guardian,treasury,winnings,weekly}'::text[]`).notNull(),
    /** This device's Hide amounts: its pushes say "amount hidden". */
    hideAmounts: boolean("hide_amounts").notNull().default(false),
    /** The device's time zone (IANA), for times in its pushes and its quiet hours. */
    tz: text().notNull().default("UTC"),
    /** Quiet hours, 22:00–07:00 in `tz`: pushes arrive silently; guardian risk still rings. */
    quiet: boolean().notNull().default(false),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("push_endpoint_idx").on(t.endpoint), index("push_account_idx").on(t.net, t.account)],
);

/** Each agent's thinking for a UTC day, paid on-chain from its own account to the House the next day (D28, R55). */
export const thinkingPayments = pgTable(
  "thinking_payments",
  {
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    day: text().notNull(),
    usd: numeric({ precision: 12, scale: 6 }).notNull(),
    tinybars: numeric({ precision: 30, scale: 0 }).notNull(),
    transactionId: text("transaction_id"),
    state: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("thinking_payments_day_idx").on(t.agentId, t.day)],
);

/**
 * A test read from the Create agent stepper (flows/agents.md §1, step 6): the web saves the draft, the worker runs one
 * decision on live data with nothing sent (it holds the model key and the market view), and stores what the agent
 * saw, would do, the gate's checks and the thinking cost. The page reads it back by id.
 */
export const agentTestReads = pgTable(
  "agent_test_reads",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    owner: text().notNull(),
    draft: jsonb().$type<Record<string, unknown>>().notNull(),
    /** `waiting`, `running`, `done`, `failed`. */
    state: text().notNull(),
    result: jsonb().$type<Record<string, unknown> | null>(),
    error: text(),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("agent_test_reads_state_idx").on(t.net, t.state, t.createdAt)],
);
