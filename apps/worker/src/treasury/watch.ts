import { PrivateKey, ScheduleDeleteTransaction, ScheduleId } from "@hiero-ledger/sdk";
import { type Network, TREASURY_CANCEL_KEY } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { proposalChange } from "@kakehiki/hedera";
import { and, asc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { agentClient } from "../agents/identity";
import type { Role } from "../market";

type ProposalRow = typeof schema.treasuryProposals.$inferSelect;

/** Waiting proposals read back per tick: the oldest-read first, so every one is seen within a few ticks. */
const REFRESH_PER_TICK = 25;

/**
 * Treasuries in the worker (acceptance/S06.md): an owner's ask that the app cancel a proposal (when the treasury left
 * cancelling to the app) is carried out here with the app's cancel key, which only the worker holds; and waiting
 * proposals are read back from the mirror, so a treasury nobody has open still settles (executed, expired) and an
 * owner change that ran moves its seats.
 */
export class TreasuryWatch {
  lastError: string | null = null;
  private readonly cancelKey: PrivateKey | null;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly payer: Role,
  ) {
    const raw = process.env[`TREASURY_CANCEL_KEY_${network.toUpperCase()}`];
    const key = raw ? PrivateKey.fromStringECDSA(raw.replace(/^0x/, "")) : null;
    // A key that isn't the one every proposal names can't delete anything: refuse it at boot rather than per ask.
    if (key && key.publicKey.toStringRaw() !== TREASURY_CANCEL_KEY[network]) {
      this.lastError = `TREASURY_CANCEL_KEY_${network.toUpperCase()} isn't the app's cancel key`;
      this.cancelKey = null;
    } else this.cancelKey = key;
  }

  async tick(): Promise<void> {
    try {
      await this.cancels();
      await this.refresh();
      if (this.lastError?.startsWith("tick:")) this.lastError = null;
    } catch (error) {
      this.lastError = `tick: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /** Every waiting proposal an owner asked the app to cancel: a `ScheduleDelete` signed with the app's key. */
  private async cancels(): Promise<void> {
    const asked = await this.db
      .select()
      .from(schema.treasuryProposals)
      .where(
        and(
          eq(schema.treasuryProposals.net, this.network),
          eq(schema.treasuryProposals.state, "waiting"),
          isNotNull(schema.treasuryProposals.cancelAskedBy),
          isNull(schema.treasuryProposals.cancelledBy),
        ),
      );
    if (!asked.length) return;
    if (!this.cancelKey) {
      this.lastError ??= `TREASURY_CANCEL_KEY_${this.network.toUpperCase()} not set: ${asked.length} cancel asks wait`;
      return;
    }
    const client = agentClient(this.network, this.payer.accountId, this.payerKey());
    try {
      for (const p of asked) await this.cancelOne(client, p);
    } finally {
      client.close();
    }
  }

  private payerKey(): PrivateKey {
    return PrivateKey.fromStringECDSA(this.payer.privateKey.replace(/^0x/, ""));
  }

  private async cancelOne(client: ReturnType<typeof agentClient>, p: ProposalRow): Promise<void> {
    const [treasury] = await this.db
      .select({ cancelBy: schema.treasuries.cancelBy })
      .from(schema.treasuries)
      .where(eq(schema.treasuries.id, p.treasuryId));
    // Only a treasury that left cancelling to the app; anything else is its holder's to delete from their wallet.
    if (treasury?.cancelBy !== "app" || !this.cancelKey) return;
    const frozen = new ScheduleDeleteTransaction()
      .setScheduleId(ScheduleId.fromString(p.scheduleId))
      .freezeWith(client);
    await frozen.sign(this.cancelKey);
    const txId = frozen.transactionId?.toString() ?? null;
    const receipt = await (await frozen.execute(client))
      .getReceiptQuery()
      .setValidateStatus(false)
      .execute(client);
    const status = receipt.status.toString();
    if (status === "SUCCESS" || status === "SCHEDULE_ALREADY_DELETED") {
      await this.db
        .update(schema.treasuryProposals)
        .set({
          state: "cancelled",
          cancelledBy: `the app (asked by ${p.cancelAskedBy})`,
          cancelTx: txId,
          updatedAt: new Date(),
        })
        .where(eq(schema.treasuryProposals.id, p.id));
      console.log(`[treasury:${this.network}] cancelled ${p.scheduleId} for ${p.cancelAskedBy}`);
      return;
    }
    // Ran or expired first: the ask is moot; the refresh settles it from the mirror.
    if (status === "SCHEDULE_ALREADY_EXECUTED" || status === "SCHEDULE_PENDING_EXPIRATION") {
      await this.db
        .update(schema.treasuryProposals)
        .set({ cancelAskedBy: null, updatedAt: new Date() })
        .where(eq(schema.treasuryProposals.id, p.id));
      return;
    }
    this.lastError = `cancel ${p.scheduleId}: ${status}`;
  }

  /** Waiting proposals read back from the mirror, oldest-read first; an owner change that ran moves the seats. */
  private async refresh(): Promise<void> {
    const waiting = await this.db
      .select()
      .from(schema.treasuryProposals)
      .where(
        and(eq(schema.treasuryProposals.net, this.network), eq(schema.treasuryProposals.state, "waiting")),
      )
      .orderBy(asc(schema.treasuryProposals.updatedAt))
      .limit(REFRESH_PER_TICK);
    if (!waiting.length) return;
    const treasuries = await this.db
      .select()
      .from(schema.treasuries)
      .where(
        inArray(
          schema.treasuries.id,
          waiting.map((p) => p.treasuryId),
        ),
      );
    for (const p of waiting) {
      const treasury = treasuries.find((t) => t.id === p.treasuryId);
      if (!treasury) continue;
      const change = await proposalChange(this.network, p, treasury.owners).catch(() => null);
      await this.db
        .update(schema.treasuryProposals)
        .set({ ...(change ?? {}), updatedAt: new Date() })
        .where(eq(schema.treasuryProposals.id, p.id));
      if (change?.state === "executed" && p.move.kind === "owners" && p.move.accounts) {
        await this.db
          .update(schema.treasuries)
          .set({ owners: p.move.accounts, threshold: p.move.threshold, updatedAt: new Date() })
          .where(eq(schema.treasuries.id, treasury.id));
      }
    }
  }
}
