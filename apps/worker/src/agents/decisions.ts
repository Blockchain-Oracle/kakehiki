import {
  canonicalJson,
  type DecisionFields,
  decisionRecord,
  type EntityId,
  type ExecutionFields,
  executionRecord,
  type Network,
  sha256,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { publicClient, weibarsToHbar } from "@kakehiki/hedera";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { type Hex, TransactionReceiptNotFoundError } from "viem";
import type { Journal } from "./journal";

/**
 * A decision still open this long after it was made, and not running here, was interrupted (a restart, a lost
 * receipt): every transaction it signed has landed or expired by then (Hedera's 120 s validity window, plus margin).
 */
export const RECONCILE_AFTER_MS = 180_000;

type FlowState = (typeof schema.flowStateEnum.enumValues)[number];

const FLOW_OF: Record<ExecutionFields["status"], FlowState> = {
  done: "done",
  failed: "failed",
  refused: "rejected",
  skipped: "cancelled",
};

export interface Decided {
  id: string;
  n: number;
  /** Where the decision record sits on the agent's topic. */
  sequence: number;
}

export type DecisionInput = Omit<DecisionFields, "agent" | "n" | "ts" | "inputs"> & {
  /** What the decision was made on, kept whole in the database; the record carries its hash. */
  inputs: Record<string, unknown>;
};

/**
 * An agent's decisions (F14): each is written to its topic before it acts, whether it acts, holds or is blocked,
 * and its result after; the database row is stored in the same transaction as each record, so the two never
 * disagree. One at a time per agent, numbered from 1.
 */
export class DecisionLog {
  private queue: Promise<unknown> = Promise.resolve();
  /** Decisions acting in this process right now: reconciling leaves them alone. */
  private readonly running = new Set<string>();

  constructor(
    private readonly db: Db,
    private readonly journal: Journal,
    private readonly agentId: string,
    private readonly account: EntityId,
    private readonly network: Network,
  ) {}

  /** Writes the decision record; resolves once it is on the topic. Throws (and nothing should act) if it can't be. */
  decide(input: DecisionInput): Promise<Decided> {
    const run = this.queue.then(async () => {
      const [{ next } = { next: 1 }] = await this.db
        .select({ next: sql<number>`coalesce(max(${schema.decisions.n}), 0) + 1` })
        .from(schema.decisions)
        .where(eq(schema.decisions.agentId, this.agentId));
      const inputsHash = await sha256(canonicalJson(input.inputs));
      const fields: DecisionFields = {
        ...input,
        agent: this.account,
        n: Number(next),
        ts: Date.now(),
        inputs: inputsHash,
      };
      let id = "";
      const appended = await this.journal.append(
        (prev) => decisionRecord(fields, prev),
        async (tx, stored) => {
          const [row] = await tx
            .insert(schema.decisions)
            .values({
              agentId: this.agentId,
              net: this.network,
              n: fields.n,
              outcome: fields.outcome,
              action: fields.action,
              reason: fields.why,
              inputs: {
                ...JSON.parse(canonicalJson(input.inputs)),
                market: fields.market,
                size: fields.size,
                px: fields.px,
              },
              checks: { list: fields.checks, feeds: fields.feeds },
              model: fields.model,
              memoryHash: fields.mem ?? null,
              chance: fields.chance ?? null,
              prevHash: stored.prev,
              recordHash: stored.hash,
              executionState: fields.outcome === "act" ? "requested" : null,
            })
            .returning({ id: schema.decisions.id });
          if (!row) throw new Error("The decision row wasn't stored");
          id = row.id;
        },
      );
      await this.db
        .update(schema.decisions)
        .set({ decisionSeq: appended.sequence })
        .where(eq(schema.decisions.id, id));
      if (fields.outcome === "act") this.running.add(id);
      return { id, n: fields.n, sequence: appended.sequence };
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Writes the execution record for a decision it acted on, and its result on the decision's row. */
  executed(decided: Decided, result: Omit<ExecutionFields, "agent" | "ref" | "ts">): Promise<void> {
    const run = this.queue.then(async () => {
      const fields: ExecutionFields = { ...result, agent: this.account, ref: decided.n, ts: Date.now() };
      const appended = await this.journal.append(
        (prev) => executionRecord(fields, prev),
        async (tx, stored) => {
          await tx
            .update(schema.decisions)
            .set({
              executionHash: stored.hash,
              executionState: FLOW_OF[fields.status],
              executionTxId: fields.tx,
            })
            .where(eq(schema.decisions.id, decided.id));
        },
      );
      await this.db
        .update(schema.decisions)
        .set({ executionSeq: appended.sequence })
        .where(eq(schema.decisions.id, decided.id));
      this.running.delete(decided.id);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Stores a transaction signed for a decision, before it is sent. */
  async sent(decided: Decided, hash: Hex): Promise<void> {
    await this.db
      .update(schema.decisions)
      .set({ sentTxs: sql`array_append(${schema.decisions.sentTxs}, ${hash})` })
      .where(eq(schema.decisions.id, decided.id));
  }

  /** An action that threw: its outcome is unknown until its transactions settle, so it is left for `reconcile`. */
  interrupted(decided: Decided): void {
    this.running.delete(decided.id);
  }

  /**
   * Closes decisions that acted but have no result, once old enough that whatever they signed has landed or
   * expired: the result comes from those transactions' receipts, or "skipped" when nothing was sent.
   */
  async reconcile(nowMs = Date.now()): Promise<number> {
    const open = await this.db
      .select({ id: schema.decisions.id, n: schema.decisions.n, sentTxs: schema.decisions.sentTxs })
      .from(schema.decisions)
      .where(
        and(
          eq(schema.decisions.agentId, this.agentId),
          eq(schema.decisions.executionState, "requested"),
          isNull(schema.decisions.executionHash),
          lt(schema.decisions.createdAt, new Date(nowMs - RECONCILE_AFTER_MS)),
        ),
      )
      .orderBy(schema.decisions.n);
    let closed = 0;
    for (const row of open) {
      if (this.running.has(row.id)) continue;
      const receipts = await Promise.all(row.sentTxs.map((hash) => this.receipt(hash as Hex)));
      const landed = receipts.filter((r) => r !== null);
      const fee = landed.reduce((sum, r) => sum + r.feeWeibars, 0n);
      const last = landed.at(-1);
      const status: ExecutionFields["status"] =
        landed.length === 0
          ? "skipped"
          : landed.every((r) => r.success) && landed.length === row.sentTxs.length
            ? "done"
            : "failed";
      const fill =
        row.sentTxs.length === 0
          ? "interrupted before it sent anything"
          : landed.length < row.sentTxs.length
            ? `interrupted; ${landed.length} of its ${row.sentTxs.length} signed transactions landed`
            : status === "done"
              ? "interrupted; closed from its receipts"
              : "interrupted; a transaction reverted";
      await this.executed(
        { id: row.id, n: row.n, sequence: 0 },
        {
          status,
          tx: last?.hash ?? null,
          fee: landed.length === 0 ? null : weibarsToHbar(fee).toFixed(6),
          fill,
        },
      );
      closed += 1;
    }
    return closed;
  }

  private async receipt(hash: Hex): Promise<{ hash: Hex; success: boolean; feeWeibars: bigint } | null> {
    try {
      const r = await publicClient(this.network).getTransactionReceipt({ hash });
      return { hash, success: r.status === "success", feeWeibars: r.gasUsed * r.effectiveGasPrice };
    } catch (error) {
      // Only "no such transaction" means it never landed; anything else (the relay down) is retried next tick.
      if (error instanceof TransactionReceiptNotFoundError) return null;
      throw error;
    }
  }
}
