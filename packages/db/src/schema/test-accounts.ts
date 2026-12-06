import {
  bigint,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { amount, createdAt, updatedAt } from "./columns";
import { netEnum } from "./enums";

/**
 * A test account's way from a key in someone's browser to a funded Hedera account (flows/money.md §2). The web app
 * writes the request; the worker's funder, which alone holds the funding key, moves it on:
 * - `requested` → the funder creates the account with the browser's public key and the HBAR grant → `created`;
 * - the browser associates USDC itself, signed by its key → `associated` (the page tells us);
 * - the funder sends the USDC grant → `funded`.
 * `out` when our stock can't fund it (nothing was created); `failed` with the reason. A request is never repeated:
 * the browser's public key is unique, so a reopened tab resumes the same account.
 */
export const testAccountStateEnum = pgEnum("test_account_state", [
  "requested",
  "created",
  "associated",
  "funded",
  "out",
  "failed",
]);

export const testAccounts = pgTable(
  "test_accounts",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    /** The browser's ECDSA public key, compressed, hex without 0x. The private key never leaves the browser. */
    publicKey: text("public_key").notNull(),
    evmAddress: text("evm_address").notNull(),
    /** A random id the browser keeps, so one browser holds one test account. */
    browserId: text("browser_id").notNull(),
    /** SHA-256 of the requester's IP address with our salt; never the address itself. */
    ipHash: text("ip_hash").notNull(),
    /** A judge code lifts the per-IP limit only. */
    judgeCode: text("judge_code"),
    state: testAccountStateEnum().notNull().default("requested"),
    accountId: text("account_id"),
    createTxId: text("create_tx_id"),
    associateTxId: text("associate_tx_id"),
    fundTxId: text("fund_tx_id"),
    hbarGranted: amount("hbar_granted"),
    usdcGranted: amount("usdc_granted"),
    failure: text(),
    /** Set when the funder takes it, so two funder ticks never create two accounts for one key. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("test_accounts_key_idx").on(t.net, t.publicKey),
    index("test_accounts_state_idx").on(t.net, t.state),
    index("test_accounts_ip_idx").on(t.ipHash, t.createdAt),
    index("test_accounts_account_idx").on(t.net, t.accountId),
  ],
);

/** "Get test funds": one top-up a day per test account, sent by the funder. */
export const testTopUpStateEnum = pgEnum("test_top_up_state", ["requested", "sent", "out", "failed"]);

export const testTopUps = pgTable(
  "test_top_ups",
  {
    id: uuid().primaryKey().defaultRandom(),
    net: netEnum().notNull(),
    accountId: text("account_id").notNull(),
    /** The asker's salted IP hash, for a wallet Kakehiki didn't make (a few top-ups a day per address). */
    ipHash: text("ip_hash"),
    state: testTopUpStateEnum().notNull().default("requested"),
    txId: text("tx_id"),
    hbar: amount("hbar"),
    usdc: amount("usdc"),
    failure: text(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("test_top_ups_account_idx").on(t.net, t.accountId, t.createdAt),
    index("test_top_ups_state_idx").on(t.net, t.state),
    index("test_top_ups_ip_idx").on(t.net, t.ipHash, t.createdAt),
  ],
);

/** The funder's stock as it last read it, so the page can say "out" before anyone asks. */
export const funderStatus = pgTable("funder_status", {
  net: netEnum().primaryKey(),
  accountId: text("account_id").notNull(),
  tinybars: bigint("tinybars", { mode: "bigint" }).notNull(),
  usdc: amount("usdc").notNull(),
  /** How many full grants the stock still covers (the smaller of HBAR and USDC), less the reserve. */
  grantsLeft: integer("grants_left").notNull(),
  updatedAt: updatedAt(),
});
