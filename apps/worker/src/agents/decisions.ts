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
import { eq, sql } from "drizzle-orm";
import type { Journal } from "./journal";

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
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
