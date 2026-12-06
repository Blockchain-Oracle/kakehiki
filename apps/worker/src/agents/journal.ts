import type { Client } from "@hiero-ledger/sdk";
import { type EntityId, type Network, type Sha256, sha256 } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import {
  newTransactionId,
  type Operator,
  sdkClient,
  submitRecord,
  TRANSACTION_VALID_S,
  topicMessageByTransaction,
  transactionIdAgeS,
} from "@kakehiki/hedera";
import { and, asc, desc, eq } from "drizzle-orm";

/** The mirror node trails consensus by a few seconds; past this, a transaction it doesn't show never landed. */
const MIRROR_LAG_S = 30;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Row = typeof schema.hcsRecords.$inferSelect;

export interface Appended {
  n: number;
  hash: Sha256;
  sequence: number;
  transactionId: string;
}

/**
 * One HCS topic's journal, written by its own key (an agent's decisions). A record is built from the previous
 * record's hash, stored, then sent under a transaction id fixed at storing, in order, one at a time; `append`
 * resolves once it reached consensus, so a caller that must log before acting acts only after. On a restart the
 * stored records go out first: a record whose id is still valid is resent as it is (the network refuses a second
 * copy); an older one is looked up on the mirror node and sent under a new id only if it never landed.
 */
export class Journal {
  private readonly client: Client;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly db: Db,
    private readonly operator: Operator,
    readonly topicId: EntityId,
  ) {
    this.client = sdkClient(operator);
  }

  private get network(): Network {
    return this.operator.network;
  }

  close(): void {
    this.client.close();
  }

  /**
   * Adds the record `build` makes from the previous record's hash; `alongside` runs in the same database
   * transaction as storing it (the caller's own row for it). Resolves with its sequence once it is on the topic.
   */
  append(
    build: (prev: Sha256 | null) => string,
    alongside?: (tx: Tx, stored: { n: number; hash: Sha256; prev: Sha256 | null }) => Promise<void>,
  ): Promise<Appended> {
    const run = this.queue.then(async () => {
      const stored = await this.db.transaction(async (tx) => {
        const [last] = await tx
          .select({ n: schema.hcsRecords.n, hash: schema.hcsRecords.hash })
          .from(schema.hcsRecords)
          .where(this.mine())
          .orderBy(desc(schema.hcsRecords.n))
          .limit(1);
        const prev = (last?.hash as Sha256 | undefined) ?? null;
        const body = build(prev);
        const record = { n: (last?.n ?? 0) + 1, hash: await sha256(body), prev };
        await tx.insert(schema.hcsRecords).values({
          net: this.network,
          topicId: this.topicId,
          n: record.n,
          body,
          hash: record.hash,
          prev,
          transactionId: newTransactionId(this.operator),
          state: "queued",
        });
        await alongside?.(tx, record);
        return record;
      });
      const rows = await this.flushQueued();
      const row = rows.get(stored.n);
      if (!row?.sequence) throw new Error(`Record ${stored.n} on ${this.topicId} isn't confirmed`);
      return { n: stored.n, hash: stored.hash, sequence: row.sequence, transactionId: row.transactionId };
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Sends whatever is still queued, in order (at boot, and before each new record). */
  flush(): Promise<void> {
    const run = this.queue.then(() => this.flushQueued().then(() => undefined));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private mine() {
    return and(eq(schema.hcsRecords.net, this.network), eq(schema.hcsRecords.topicId, this.topicId));
  }

  /** Confirms every queued record in order; stops at the first that can't go yet, so the chain never reorders. */
  private async flushQueued(): Promise<Map<number, Row>> {
    const queued = await this.db
      .select()
      .from(schema.hcsRecords)
      .where(and(this.mine(), eq(schema.hcsRecords.state, "queued")))
      .orderBy(asc(schema.hcsRecords.n));
    const done = new Map<number, Row>();
    for (const row of queued) done.set(row.n, await this.send(row));
    return done;
  }

  private async send(row: Row): Promise<Row> {
    let transactionId = row.transactionId;
    try {
      const ageS = transactionIdAgeS(transactionId, Date.now());
      if (ageS > TRANSACTION_VALID_S) {
        const landed = await topicMessageByTransaction(this.network, this.topicId, transactionId);
        if (typeof landed === "number") return await this.confirm(row, landed);
        if (landed === null && ageS < TRANSACTION_VALID_S + MIRROR_LAG_S) {
          throw new Error(`Waiting for the mirror node to show ${transactionId}`);
        }
        transactionId = newTransactionId(this.operator);
        await this.db
          .update(schema.hcsRecords)
          .set({ transactionId })
          .where(and(this.mine(), eq(schema.hcsRecords.n, row.n)));
      }
      const { sequence } = await submitRecord(this.client, this.topicId, row.body, transactionId);
      return await this.confirm({ ...row, transactionId }, sequence);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.db
        .update(schema.hcsRecords)
        .set({ attempts: row.attempts + 1, lastError: message.slice(0, 500) })
        .where(and(this.mine(), eq(schema.hcsRecords.n, row.n)));
      throw new Error(`Record ${row.n} on ${this.topicId}: ${message}`);
    }
  }

  private async confirm(row: Row, sequence: number): Promise<Row> {
    const [updated] = await this.db
      .update(schema.hcsRecords)
      .set({ state: "confirmed", sequence, lastError: null })
      .where(and(this.mine(), eq(schema.hcsRecords.n, row.n)))
      .returning();
    if (!updated) throw new Error(`Record ${row.n} on ${this.topicId} vanished`);
    return updated;
  }
}
