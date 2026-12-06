/**
 * The test funder (testnet only, D6): the one process that holds the funding key. It turns a browser's test-account
 * request into a funded Hedera account and sends the daily top-ups (flows/money.md §2–3).
 *
 * The browser keeps its own ECDSA key; Hedera requires the alias's key to sign an AccountCreate with an EVM alias, so
 * the funder doesn't create the account: it sends the HBAR grant to the key's EVM address, which makes the account
 * (a hollow one), and the browser's first signed step, associating USDC, completes it. Then the funder sends the USDC
 * grant. Every send is written ahead: its transaction id is stored before it goes out and reused while Hedera still
 * dedupes it (120 s), and after that only the mirror node's record of it decides whether to send again (D51).
 */
import {
  AccountId,
  Hbar,
  PrecheckStatusError,
  Status,
  TokenId,
  TransactionId,
  TransactionReceiptQuery,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import {
  type EntityId,
  NETWORK_CONFIG,
  type Network,
  TEST_ACCOUNT,
  USDC_DECIMALS,
  usd,
} from "@kakehiki/core";
import {
  claimTestAccount,
  claimTopUp,
  type Db,
  saveFunderStatus,
  schema,
  type TestAccountRow,
  type TestTopUpRow,
  updateTestAccount,
  updateTopUp,
} from "@kakehiki/db";
import {
  accountByEvmAddress,
  accountInfo,
  newTransactionId,
  sdkClient,
  TRANSACTION_VALID_S,
  tokenRelationship,
  transactionIdAgeS,
  transactionResult,
  untilMirrored,
} from "@kakehiki/hedera";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Hex } from "viem";
import { topUpFloats } from "../agents/float";
import type { Role } from "../market";

const STOCK_EVERY_MS = 30_000;
/** Test accounts' agents' fee floats, looked at every 10 minutes (each topped up once a day at most). */
const FLOATS_EVERY_MS = 600_000;
const TINYBARS_PER_HBAR = 100_000_000n;
/** HBAR the funder keeps for its own fees, never granted. */
const OWN_FEES_TINYBARS = 2n * TINYBARS_PER_HBAR;
/** How long a send waits for the mirror node to show what it made. */
const MIRROR_WAIT_MS = 30_000;

const GRANT_TINYBARS = BigInt(TEST_ACCOUNT.grant.hbar) * TINYBARS_PER_HBAR;
const GRANT_USDC = usd(TEST_ACCOUNT.grant.usdc);
const TOP_UP_TINYBARS = BigInt(TEST_ACCOUNT.topUp.hbar) * TINYBARS_PER_HBAR;
const TOP_UP_USDC = usd(TEST_ACCOUNT.topUp.usdc);

export interface FunderHealth {
  account: EntityId;
  grantsLeft: number | null;
  lastError: string | null;
}

export class Funder {
  readonly health: FunderHealth;
  private readonly client;
  private readonly usdc: EntityId;
  private stockReadAt = 0;
  private floatsAt = 0;
  private stock: { tinybars: bigint; usdc: bigint } | null = null;
  private warned = false;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly role: Role,
  ) {
    if (network !== "testnet") throw new Error("The test funder runs on testnet only");
    this.client = sdkClient(role);
    this.usdc = NETWORK_CONFIG[network].usdc as EntityId;
    this.health = { account: role.accountId, grantsLeft: null, lastError: null };
  }

  /** One pass: refresh the stock now and then, then one account step and one top-up. */
  async tick(): Promise<void> {
    try {
      if (Date.now() - this.stockReadAt > STOCK_EVERY_MS) await this.readStock();
      const row = await claimTestAccount(this.db, this.network);
      if (row) await this.advance(row);
      const topUp = await claimTopUp(this.db, this.network);
      if (topUp) await this.sendTopUp(topUp);
      if (Date.now() - this.floatsAt > FLOATS_EVERY_MS) {
        this.floatsAt = Date.now();
        await this.agentFloats();
      }
      this.health.lastError = null;
    } catch (error) {
      this.health.lastError = error instanceof Error ? error.message : String(error);
      console.error(`[funder:${this.network}]`, this.health.lastError);
    }
  }

  close(): void {
    this.client.close();
  }

  /** Agents owned by test accounts get their fee float topped up from here once a day (flows/agents.md "Fees"). */
  private async agentFloats(): Promise<void> {
    const owners = await this.db
      .select({ accountId: schema.testAccounts.accountId })
      .from(schema.testAccounts)
      .where(
        and(eq(schema.testAccounts.net, this.network), sql`${schema.testAccounts.accountId} is not null`),
      );
    const result = await topUpFloats(
      this.db,
      this.network,
      this.role,
      owners.map((o) => o.accountId as string),
    );
    if (result.lastError) console.error(`[funder:${this.network}] float`, result.lastError);
  }

  /**
   * The funder's balance less what it already owes: grants promised to accounts still on their way (the HBAR of
   * requested ones, the USDC of created and associated ones). The page reads `grantsLeft` to offer or refuse.
   */
  private async readStock(): Promise<void> {
    const [info, usdc, owed] = await Promise.all([
      accountInfo(this.network, this.role.accountId),
      tokenRelationship(this.network, this.role.accountId, this.usdc),
      this.owed(),
    ]);
    if (!info) throw new Error(`The funder ${this.role.accountId} is not on the mirror node`);
    const tinybars = BigInt(info.tinybars) - OWN_FEES_TINYBARS - owed.tinybars;
    const usdcFree = BigInt(usdc?.balance ?? 0) - owed.usdc;
    const byHbar = tinybars > 0n ? Number(tinybars / GRANT_TINYBARS) : 0;
    const byUsdc = usdcFree > 0n ? Number(usdcFree / GRANT_USDC) : 0;
    const grantsLeft = Math.max(0, Math.min(byHbar, byUsdc) - TEST_ACCOUNT.reserveGrants);
    this.stock = { tinybars, usdc: usdcFree };
    this.stockReadAt = Date.now();
    this.health.grantsLeft = grantsLeft;
    await saveFunderStatus(this.db, {
      net: this.network,
      accountId: this.role.accountId,
      tinybars: BigInt(info.tinybars),
      usdc: BigInt(usdc?.balance ?? 0),
      grantsLeft,
    });
    const low = grantsLeft < TEST_ACCOUNT.warnGrants;
    if (low && !this.warned) {
      console.warn(
        `[funder:${this.network}] low stock: ${grantsLeft} test accounts left ` +
          `(${Number(info.tinybars) / 1e8} HBAR, ${Number(usdc?.balance ?? 0) / 10 ** USDC_DECIMALS} USDC). ` +
          `Refill ${this.role.accountId} from the Hedera and Circle faucets.`,
      );
    }
    this.warned = low;
  }

  private async owed(): Promise<{ tinybars: bigint; usdc: bigint }> {
    const t = schema.testAccounts;
    const rows = await this.db
      .select({ state: t.state, n: sql<number>`count(*)::int` })
      .from(t)
      .where(and(eq(t.net, this.network), inArray(t.state, ["requested", "created", "associated"])))
      .groupBy(t.state);
    let tinybars = 0n;
    let usdcOwed = 0n;
    for (const { state, n } of rows) {
      if (state === "requested") tinybars += BigInt(n) * GRANT_TINYBARS;
      usdcOwed += BigInt(n) * GRANT_USDC;
    }
    return { tinybars, usdc: usdcOwed };
  }

  /** Whether the stock covers one more grant of this much, after what is already promised. */
  private covers(tinybars: bigint, usdc: bigint): boolean {
    if (!this.stock) return false;
    return this.stock.tinybars >= tinybars && this.stock.usdc >= usdc;
  }

  private async advance(row: TestAccountRow): Promise<void> {
    if (row.state === "requested") await this.create(row);
    else if (row.state === "associated") await this.fund(row);
  }

  /** Sends the HBAR grant to the browser key's EVM address, which creates the account. */
  private async create(row: TestAccountRow): Promise<void> {
    const evm = row.evmAddress as Hex;
    const existing = await accountByEvmAddress(this.network, evm);
    if (existing && !row.createTxId) {
      // The address already has an account (made outside Kakehiki): grant to it as it is.
      await updateTestAccount(this.db, row.id, {
        state: "created",
        accountId: existing,
        hbarGranted: 0n,
        claimedAt: null,
      });
      return;
    }
    if (!row.createTxId && !this.covers(GRANT_TINYBARS, GRANT_USDC)) {
      // Nothing was sent: the page says so truthfully and offers a wallet instead (decision 15).
      await updateTestAccount(this.db, row.id, { state: "out", claimedAt: null });
      return;
    }
    const txId = await this.sendOnce(
      row.createTxId,
      (id) => updateTestAccount(this.db, row.id, { createTxId: id }),
      (tx) =>
        tx
          .addHbarTransfer(
            AccountId.fromString(this.role.accountId),
            Hbar.fromTinybars((-GRANT_TINYBARS).toString()),
          )
          .addHbarTransfer(AccountId.fromEvmAddress(0, 0, evm), Hbar.fromTinybars(GRANT_TINYBARS.toString()))
          .setTransactionMemo(TEST_ACCOUNT.memo),
    );
    if (txId === "pending") return;
    if (txId === "failed") {
      await updateTestAccount(this.db, row.id, {
        state: "failed",
        failure: "The HBAR grant was refused",
        claimedAt: null,
      });
      return;
    }
    const accountId = await untilMirrored(
      `the account at ${evm}`,
      () => accountByEvmAddress(this.network, evm),
      MIRROR_WAIT_MS,
    );
    await updateTestAccount(this.db, row.id, {
      state: "created",
      accountId,
      createTxId: txId,
      hbarGranted: GRANT_TINYBARS,
      claimedAt: null,
    });
    if (this.stock) this.stock.tinybars -= GRANT_TINYBARS;
    console.log(`[funder:${this.network}] test account ${accountId} made (${evm}) · ${txId}`);
  }

  /** Sends the USDC grant once the browser's key has associated USDC (and so completed the account). */
  private async fund(row: TestAccountRow): Promise<void> {
    const accountId = row.accountId as EntityId | null;
    if (!accountId) throw new Error(`Test account ${row.id} is associated but has no account id`);
    const associated = await untilMirrored(
      `${accountId}'s USDC association`,
      () => tokenRelationship(this.network, accountId, this.usdc),
      MIRROR_WAIT_MS,
    ).catch(() => null);
    if (!associated) return; // taken again after the reclaim delay; the page keeps waiting
    if (!row.fundTxId && !this.covers(0n, GRANT_USDC)) {
      await updateTestAccount(this.db, row.id, { state: "out", claimedAt: null });
      return;
    }
    const txId = await this.sendOnce(
      row.fundTxId,
      (id) => updateTestAccount(this.db, row.id, { fundTxId: id }),
      (tx) =>
        tx
          .addTokenTransfer(
            TokenId.fromString(this.usdc),
            AccountId.fromString(this.role.accountId),
            -Number(GRANT_USDC),
          )
          .addTokenTransfer(
            TokenId.fromString(this.usdc),
            AccountId.fromString(accountId),
            Number(GRANT_USDC),
          )
          .setTransactionMemo(TEST_ACCOUNT.memo),
    );
    if (txId === "pending") return;
    if (txId === "failed") {
      await updateTestAccount(this.db, row.id, {
        state: "failed",
        failure: "The USDC grant was refused",
        claimedAt: null,
      });
      return;
    }
    await updateTestAccount(this.db, row.id, {
      state: "funded",
      fundTxId: txId,
      usdcGranted: GRANT_USDC,
      claimedAt: null,
    });
    if (this.stock) this.stock.usdc -= GRANT_USDC;
    console.log(`[funder:${this.network}] test account ${accountId} funded · ${txId}`);
  }

  private async sendTopUp(row: TestTopUpRow): Promise<void> {
    if (!row.txId && !this.covers(TOP_UP_TINYBARS, TOP_UP_USDC)) {
      await updateTopUp(this.db, row.id, { state: "out", claimedAt: null });
      return;
    }
    // USDC only to an account that can hold it (a wallet may not have allowed USDC yet): otherwise the whole transfer
    // fails. Decided once and stored, so a retry sends the same transaction.
    let usdcOut = row.usdc;
    if (usdcOut === null) {
      const relation = await tokenRelationship(
        this.network,
        row.accountId as EntityId,
        this.usdc as EntityId,
      );
      usdcOut = relation && relation.freeze_status !== "FROZEN" ? TOP_UP_USDC : 0n;
      await updateTopUp(this.db, row.id, { usdc: usdcOut });
    }
    const usdcAmount = usdcOut;
    const txId = await this.sendOnce(
      row.txId,
      (id) => updateTopUp(this.db, row.id, { txId: id }),
      (tx) =>
        withUsdc(tx, this.usdc, this.role.accountId, row.accountId, usdcAmount)
          .addHbarTransfer(
            AccountId.fromString(this.role.accountId),
            Hbar.fromTinybars((-TOP_UP_TINYBARS).toString()),
          )
          .addHbarTransfer(AccountId.fromString(row.accountId), Hbar.fromTinybars(TOP_UP_TINYBARS.toString()))
          .setTransactionMemo(TEST_ACCOUNT.memo),
    );
    if (txId === "pending") return;
    if (txId === "failed") {
      await updateTopUp(this.db, row.id, {
        state: "failed",
        failure: "The top-up was refused",
        claimedAt: null,
      });
      return;
    }
    await updateTopUp(this.db, row.id, {
      state: "sent",
      txId,
      hbar: TOP_UP_TINYBARS,
      usdc: usdcAmount,
      claimedAt: null,
    });
    if (this.stock) {
      this.stock.tinybars -= TOP_UP_TINYBARS;
      this.stock.usdc -= usdcAmount;
    }
    console.log(`[funder:${this.network}] top-up to ${row.accountId} · ${txId}`);
  }

  /**
   * Sends a transfer at most once. With no stored id: makes one, stores it, sends. With a stored id still inside
   * Hedera's dedupe window: sends it again (a duplicate answers with the first one's receipt). Past the window: the
   * mirror node's record decides: landed, refused, or never seen (then a fresh id). Returns the id that landed,
   * `failed`, or `pending` when the mirror node can't say yet.
   */
  private async sendOnce(
    stored: string | null,
    store: (id: string) => Promise<void>,
    build: (tx: TransferTransaction) => TransferTransaction,
  ): Promise<string | "failed" | "pending"> {
    let id = stored;
    if (id && transactionIdAgeS(id, Date.now()) > TRANSACTION_VALID_S) {
      const result = await transactionResult(this.network, id);
      if (result === "SUCCESS") return id;
      if (result !== null) return "failed";
      if (transactionIdAgeS(id, Date.now()) < TRANSACTION_VALID_S + 60) return "pending"; // the mirror may lag
      id = null;
    }
    if (!id) {
      id = newTransactionId(this.role);
      await store(id);
    }
    const transactionId = TransactionId.fromString(id);
    const tx = build(new TransferTransaction()).setTransactionId(transactionId).freezeWith(this.client);
    let status: Status;
    try {
      status = (await (await tx.execute(this.client)).getReceipt(this.client)).status;
    } catch (error) {
      if (error instanceof PrecheckStatusError && error.status === Status.DuplicateTransaction) {
        status = (await new TransactionReceiptQuery().setTransactionId(transactionId).execute(this.client))
          .status;
      } else if (error instanceof Error && "status" in error && error.status instanceof Status) {
        console.warn(`[funder:${this.network}] ${id}: ${error.status.toString()}`);
        return "failed";
      } else {
        throw error;
      }
    }
    return status === Status.Success ? id : "failed";
  }
}

/** Adds a USDC transfer of `amount` from `from` to `to`, or nothing when the amount is zero. */
function withUsdc(tx: TransferTransaction, token: string, from: string, to: string, amount: bigint) {
  if (amount === 0n) return tx;
  return tx
    .addTokenTransfer(TokenId.fromString(token), AccountId.fromString(from), -Number(amount))
    .addTokenTransfer(TokenId.fromString(token), AccountId.fromString(to), Number(amount));
}
