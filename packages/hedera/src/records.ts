import type { Check, DecisionOutcome, EntityId, ExecutionStatus, Network } from "@kakehiki/core";
import { z } from "zod";
import { mirrorGet } from "./mirror";

/**
 * An agent's decisions as its HCS topic holds them, read from the mirror node: the record a judge can check on
 * HashScan, the same on every server. Each decision comes with the execution record that followed it, when one did.
 */

const PAGE = 100;

const messagesSchema = z.object({
  messages: z.array(
    z.object({ sequence_number: z.number().int(), consensus_timestamp: z.string(), message: z.string() }),
  ),
  links: z.object({ next: z.string().nullable() }),
});

const checkSchema = z.object({
  name: z.string(),
  limit: z.string(),
  value: z.string(),
  pass: z.boolean(),
});

/**
 * A record carries its checks whole, by name with whether each passed, or as a count with the failed ones' names,
 * whichever fits one HCS message (`decisionRecord`); each reads here as checks, without the parts it left out.
 */
const checksSchema = z.union([
  z.array(checkSchema),
  z
    .array(z.object({ name: z.string(), pass: z.boolean() }))
    .transform((list) => list.map((c) => ({ ...c, limit: "", value: "" }))),
  z
    .object({ n: z.number().int(), failed: z.array(z.string()) })
    .transform((c) => c.failed.map((name) => ({ name, limit: "", value: "", pass: false }))),
]);

const decisionSchema = z.object({
  t: z.literal("decision"),
  n: z.number().int(),
  outcome: z.enum(["act", "hold", "blocked", "asked"]),
  action: z.string(),
  market: z.string().nullable(),
  size: z.string().nullable(),
  px: z.string().nullable(),
  why: z.string(),
  checks: checksSchema,
  model: z.string().nullable(),
});

const executionSchema = z.object({
  t: z.literal("execution"),
  ref: z.number().int(),
  status: z.enum(["done", "failed", "refused", "skipped"]),
  tx: z.string().nullable(),
  fee: z.string().nullable(),
  fill: z.string().nullable(),
});

export interface TopicExecution {
  sequence: number;
  status: ExecutionStatus;
  /** The transaction's hash or Hedera id, or null when nothing was sent. */
  tx: string | null;
  fee: string | null;
  fill: string | null;
}

export interface TopicDecision {
  n: number;
  /** Its place on the topic and when the network put it there (the timestamp HashScan finds it by). */
  sequence: number;
  consensus: string;
  atMs: number;
  outcome: DecisionOutcome;
  action: string;
  market: string | null;
  size: string | null;
  px: string | null;
  why: string;
  checks: Check[];
  model: string | null;
  /** What it did, once the execution record is on the topic. */
  execution: TopicExecution | null;
}

/** Actions that start or end a hold on new risk: the latest of them is why the House holds or trades. */
const HOLD_ACTIONS = new Set(["hold_new_risk", "resume_new_risk"]);

/** An execution record lands a few messages after its decision: a page that starts below a sequence reads this far above it. */
const EXECUTION_LAG = 50;

/**
 * An agent's latest `shown` decisions, newest first, and its latest hold or resume decision, looked for up to
 * `holdPages` pages back (100 records a page) so a hold that started hours ago still has its reason. With `before`, the
 * decisions under that sequence number: the next page of an older list.
 */
export async function topicDecisions(
  network: Network,
  topic: EntityId,
  opts: { shown: number; holdPages: number; before?: number },
): Promise<{ decisions: TopicDecision[]; hold: TopicDecision | null }> {
  const decisions: TopicDecision[] = [];
  const executions = new Map<number, TopicExecution>();
  let hold: TopicDecision | null = null;
  const below = opts.before === undefined ? "" : `&sequencenumber=lt:${opts.before + EXECUTION_LAG}`;
  let path: string | null = `/topics/${topic}/messages?order=desc&limit=${PAGE}${below}`;
  for (let page = 0; path !== null && page < Math.max(opts.holdPages, 1); page += 1) {
    const body: z.infer<typeof messagesSchema> | null = await mirrorGet(network, path, messagesSchema);
    if (!body) break;
    for (const m of body.messages) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(Buffer.from(m.message, "base64").toString("utf8"));
      } catch {
        continue;
      }
      // Newest first: an execution is read before the decision it answers.
      const execution = executionSchema.safeParse(parsed);
      if (execution.success) {
        const e = execution.data;
        if (!executions.has(e.ref))
          executions.set(e.ref, {
            sequence: m.sequence_number,
            status: e.status,
            tx: e.tx,
            fee: e.fee,
            fill: e.fill,
          });
        continue;
      }
      const decision = decisionSchema.safeParse(parsed);
      if (!decision.success) continue;
      const d = decision.data;
      const row: TopicDecision = {
        n: d.n,
        sequence: m.sequence_number,
        consensus: m.consensus_timestamp,
        atMs: Math.floor(Number(m.consensus_timestamp) * 1000),
        outcome: d.outcome,
        action: d.action,
        market: d.market,
        size: d.size,
        px: d.px,
        why: d.why,
        checks: d.checks,
        model: d.model,
        execution: executions.get(d.n) ?? null,
      };
      if (opts.before !== undefined && m.sequence_number >= opts.before) continue;
      if (decisions.length < opts.shown) decisions.push(row);
      if (hold === null && HOLD_ACTIONS.has(d.action)) hold = row;
    }
    if ((hold !== null || opts.before !== undefined) && decisions.length >= opts.shown) break;
    path = body.links.next ? body.links.next.replace(/^\/api\/v1/, "") : null;
  }
  return { decisions, hold };
}
