/**
 * A Smart DCA or Order manager agent's job as its home shows it: the plan with its buys and skips and the size the
 * rule expects next, or its orders with fills, moves and cancels, and both prices the contracts guard on. Read from
 * DcaScheduler and the order vault (their state and their logs), never from our database.
 */
import { type DcaProposal, hbarStats, sizeBuy } from "@kakehiki/agents";
import { type AgentDraft, JOBS, type Network, SMART_DCA } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import {
  agentOrders,
  type DcaPlanSnapshot,
  type DcaRun,
  dcaRuns,
  findDcaPlan,
  jobPrices,
  type OrderHistory,
  ownerOrders,
  planSnapshot,
  readDcaPlan,
  readGrant,
} from "@kakehiki/hedera";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Hex } from "viem";
import { db } from "./db";

type AgentRow = typeof schema.agents.$inferSelect;

export interface JobPrices {
  poolPrice: number;
  oraclePrice: number;
  gapBps: number;
  /** Past this gap both contracts refuse to swap (`pool-oracle-gap`): orders are held, buys wait. */
  maxGapBps: number;
}

/** What the rule says for the next buy at today's prices, while the plan is open. */
export type DcaExpected = Pick<DcaProposal, "action" | "mul" | "usd" | "why"> | null;

/** The decision behind a buy, skip or order: its number on the agent's home and its reason. */
export interface WhyRef {
  n: number;
  reason: string;
}

export type JobView =
  | {
      kind: "smart_dca";
      plan: DcaPlanSnapshot | null;
      runs: (DcaRun & { decision?: WhyRef | null })[];
      expected: DcaExpected;
      floorUsd: number;
      prices: JobPrices | null;
      atMs: number;
    }
  | {
      kind: "order_manager";
      grant: { perOrderUsd: number; untilS: number };
      creditHbar: number;
      orders: (OrderHistory & { decision: WhyRef | null; movedWhy: WhyRef | null })[];
      prices: JobPrices | null;
      atMs: number;
    };

export async function readJob(row: AgentRow, nowMs = Date.now()): Promise<JobView | null> {
  const jobs = JOBS[row.net];
  if (!jobs || (row.kind !== "smart_dca" && row.kind !== "order_manager")) return null;
  const owner = row.ownerEvm as Hex | null;
  const agent = row.evmAddress as Hex | null;
  const prices = await jobPrices(row.net, jobs)
    .then((p) => ({ ...p, maxGapBps: jobs.maxGapBps }))
    .catch(() => null);
  const settings = row.settings as { dca?: AgentDraft["dca"] };

  if (row.kind === "smart_dca") {
    const floorUsd = settings.dca?.floorUsd ?? SMART_DCA.defaultFloorUsd;
    // The worker keeps the plan's id once it has found it; reading it back from DcaScheduler is the fallback.
    const known = (row.settings as { dcaPlanId?: number }).dcaPlanId ?? null;
    const planId =
      known ?? (owner && agent ? await findDcaPlan(row.net, agent, owner).catch(() => null) : null);
    if (!planId)
      return { kind: "smart_dca", plan: null, runs: [], expected: null, floorUsd, prices, atMs: nowMs };
    const [chain, runs] = await Promise.all([
      readDcaPlan(row.net, planId),
      dcaRuns(row.net, planId, nowMs).catch(() => []),
    ]);
    const plan = planSnapshot(row.net, planId, chain);
    const why = await decisionsBySeq(
      row.id,
      runs.map((r) => ("decisionSeq" in r ? r.decisionSeq : 0)),
    );
    let expected: DcaExpected = null;
    if (plan.active && prices) {
      const stats = await hbarStats(SMART_DCA.averageDays, nowMs).catch(() => null);
      if (stats) {
        const p = sizeBuy(
          {
            baseUsd: plan.baseUsd,
            minMul: plan.minMul,
            maxMul: plan.maxMul,
            budgetLeftUsd: plan.budgetLeftUsd,
            floorUsd,
          },
          stats,
          prices.oraclePrice,
        );
        expected = { action: p.action, mul: p.mul, usd: p.usd, why: p.why };
      }
    }
    return {
      kind: "smart_dca",
      plan,
      runs: runs.map((r) => ({
        ...r,
        decision: "decisionSeq" in r ? (why.get(r.decisionSeq) ?? null) : null,
      })),
      expected,
      floorUsd,
      prices,
      atMs: nowMs,
    };
  }

  const [grant, orders] = await Promise.all([
    owner && agent ? readGrant(row.net, owner, agent).catch(() => null) : Promise.resolve(null),
    agent ? agentOrders(row.net, agent, nowMs).catch(() => []) : Promise.resolve([]),
  ]);
  const why = await decisionsBySeq(row.id, [
    ...orders.map((o) => o.decisionSeq),
    ...orders.map((o) => o.cancelled?.decisionSeq ?? 0),
  ]);
  return {
    kind: "order_manager",
    grant: { perOrderUsd: grant?.perOrderUsd ?? 0, untilS: grant?.untilS ?? 0 },
    creditHbar: grant?.creditHbar ?? 0,
    orders: orders.map((o) => ({
      ...o,
      decision: why.get(o.decisionSeq) ?? null,
      // A move is one decision: its cancel and its new order carry the same record.
      movedWhy: o.movedTo && o.cancelled ? (why.get(o.cancelled.decisionSeq) ?? null) : null,
    })),
    prices,
    atMs: nowMs,
  };
}

/** The agent's decisions behind these records (its topic's sequence numbers; 0 is the backstop or the owner). */
export async function decisionsBySeq(agentId: string, seqs: number[]): Promise<Map<number, WhyRef>> {
  const wanted = [...new Set(seqs.filter((x) => x > 0))];
  if (wanted.length === 0) return new Map();
  const rows = await db()
    .select({ n: schema.decisions.n, reason: schema.decisions.reason, seq: schema.decisions.decisionSeq })
    .from(schema.decisions)
    .where(and(eq(schema.decisions.agentId, agentId), inArray(schema.decisions.decisionSeq, wanted)))
    .catch(() => []);
  return new Map(rows.map((r) => [r.seq as number, { n: r.n, reason: r.reason }]));
}

export type OrderView = OrderHistory & { decision: WhyRef | null; movedWhy: WhyRef | null };

/** Portfolio → Orders: an owner's orders on the vault this week, the agents that placed them, and both prices. */
export interface OwnerOrders {
  orders: OrderView[];
  placers: { id: string; name: string; evmAddress: string | null }[];
  prices: JobPrices | null;
}

export async function readOwnerOrders(net: Network, owner: Hex, nowMs = Date.now()): Promise<OwnerOrders> {
  const jobs = JOBS[net];
  if (!jobs) return { orders: [], placers: [], prices: null };
  const [orders, prices, agents] = await Promise.all([
    ownerOrders(net, owner, nowMs).catch(() => []),
    jobPrices(net, jobs)
      .then((p) => ({ ...p, maxGapBps: jobs.maxGapBps }))
      .catch(() => null),
    db()
      .select({ id: schema.agents.id, name: schema.agents.name, evmAddress: schema.agents.evmAddress })
      .from(schema.agents)
      .where(
        and(
          eq(schema.agents.net, net),
          eq(schema.agents.kind, "order_manager"),
          eq(sql`lower(${schema.agents.ownerEvm})`, owner.toLowerCase()),
          isNull(schema.agents.deletedAt),
        ),
      )
      .catch(() => []),
  ]);
  const byAddress = new Map(agents.map((a) => [(a.evmAddress ?? "").toLowerCase(), a]));
  const views: OrderView[] = [];
  for (const o of orders) {
    const placer = byAddress.get(o.placedBy.toLowerCase());
    const why = placer
      ? await decisionsBySeq(placer.id, [o.decisionSeq, o.cancelled?.decisionSeq ?? 0])
      : new Map<number, WhyRef>();
    views.push({
      ...o,
      decision: why.get(o.decisionSeq) ?? null,
      movedWhy: o.movedTo && o.cancelled ? (why.get(o.cancelled.decisionSeq) ?? null) : null,
    });
  }
  return { orders: views, placers: agents, prices };
}
