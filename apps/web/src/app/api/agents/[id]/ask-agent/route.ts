import { type AgentFacts, answerAbout, type ChatTurn } from "@kakehiki/agents/talk";
import { type Persona, THINKING_CAP_USD } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { agentRow, readAsks, readDecisions, readMemory, statsFor, toView } from "@/server/agents";
import { db } from "@/server/db";
import { ipHash } from "@/server/requester";
import { owns } from "@/server/session";

const noStore = { "Cache-Control": "no-store" };
/** Questions per address per minute, and per agent per UTC day. */
const PER_MINUTE = 6;
const PER_DAY = 40;
const recent = new Map<string, number[]>();

const bodySchema = z.object({
  question: z.string().trim().min(2).max(400),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(600) }))
    .max(12)
    .default([]),
});

function limited(key: string, nowMs: number): boolean {
  const times = (recent.get(key) ?? []).filter((t) => nowMs - t < 60_000);
  if (times.length >= PER_MINUTE) return true;
  times.push(nowMs);
  recent.set(key, times);
  if (recent.size > 5_000) recent.clear();
  return false;
}

/**
 * "Ask {name}" (flows/agents.md "Talk"): one answer from the agent about itself, from its own records, by the same
 * brain that decides. Its owner may ask any of their agents; anyone may ask the House's. The model call is the
 * agent's thinking, logged with its cost like every other, so it is paid on chain with the day's thinking.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/agents/[id]/ask-agent">,
): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row || row.deletedAt) return Response.json({ error: "not-found" }, { status: 404, headers: noStore });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  if (!row.isHouse && !(await owns(row.net, row.ownerAccount)))
    return Response.json({ error: "agent-ask-owner-only" }, { status: 403, headers: noStore });
  const nowMs = Date.now();
  if (limited(ipHash(request), nowMs))
    return Response.json({ error: "rate-limited" }, { status: 429, headers: noStore });

  const dayStart = new Date(new Date(nowMs).toISOString().slice(0, 10));
  const [today] = await db()
    .select({
      asked: sql<number>`count(*) filter (where ${schema.modelCalls.purpose} = 'chat')::int`,
      usd: sql<string>`coalesce(sum(${schema.modelCalls.costUsd}), 0)`,
    })
    .from(schema.modelCalls)
    .where(and(eq(schema.modelCalls.agentId, row.id), gte(schema.modelCalls.createdAt, dayStart)));
  if ((today?.asked ?? 0) >= PER_DAY || Number(today?.usd ?? 0) >= THINKING_CAP_USD.perAgentPerDay)
    return Response.json({ error: "agent-brain-budget" }, { status: 429, headers: noStore });

  const view = toView(row);
  const [stats, decisions, memory, asks] = await Promise.all([
    statsFor([row], "season"),
    readDecisions(row.id, { limit: 12 }),
    readMemory(row.id),
    readAsks([row.id]),
  ]);
  const s = stats.get(row.id);
  const limits = row.limits as Partial<{
    perTradeUsd: number;
    perDayUsd: number;
    budgetUsd: number;
    askAboveUsd: number | null;
    stopAfterLosses: number | null;
  }> | null;
  const facts: AgentFacts = {
    name: row.name,
    kind: row.kind,
    persona: (view.persona as Persona | null) ?? null,
    instructions: view.instructions ?? "",
    autonomy: row.autonomy,
    state: row.state,
    network: row.net,
    limits: limits
      ? {
          perTradeUsd: Number(limits.perTradeUsd ?? 0),
          perDayUsd: Number(limits.perDayUsd ?? 0),
          budgetUsd: Number(limits.budgetUsd ?? 0),
          askAboveUsd: limits.askAboveUsd ?? null,
          stopAfterLosses: limits.stopAfterLosses ?? null,
        }
      : null,
    season: s
      ? {
          decisions: s.decisions,
          calls: s.calls,
          resolved: s.resolved,
          won: s.won,
          pnlUsd: s.pnlUsd,
          returnPct: s.returnPct,
          brier: s.brier,
          thinkingUsd: s.thinkingUsd,
        }
      : null,
    decisions: decisions.map((d) => ({
      n: d.n,
      atMs: d.atMs,
      outcome: d.outcome,
      action: d.action,
      market: d.market,
      sizeUsd: d.size,
      chance: d.chance,
      why: d.why,
      grade: typeof d.grade?.result === "string" ? d.grade.result : null,
    })),
    knows: memory
      .filter((m) => m.kind === "knows" && !m.disputed)
      .map((m) => m.text)
      .slice(0, 12),
    learned: memory
      .filter((m) => m.kind === "learned")
      .map((m) => m.text)
      .slice(0, 8),
    asks: asks.map((a) => ({ summary: a.summary, state: a.state })),
  };

  try {
    const { text, usage } = await answerAbout(facts, parsed.data.question, parsed.data.history as ChatTurn[]);
    await db()
      .insert(schema.modelCalls)
      .values({
        net: row.net,
        agentId: row.id,
        purpose: "chat",
        model: usage.model,
        effort: usage.effort,
        inputTokens: usage.inputTokens,
        cachedTokens: usage.cachedTokens,
        outputTokens: usage.outputTokens,
        costUsd: usage.costUsd.toFixed(6),
        ms: usage.ms,
      });
    return Response.json({ text, costUsd: usage.costUsd }, { headers: noStore });
  } catch (error) {
    console.error("ask agent", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  }
}
