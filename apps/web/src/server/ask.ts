import { type AgentFacts, answerAbout, type ChatTurn } from "@kakehiki/agents/talk";
import { type Persona, THINKING_CAP_USD } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { and, eq, gte, sql } from "drizzle-orm";
import { readAsks, readDecisions, readMemory, statsFor, toView } from "./agents";
import { db } from "./db";
import type { Owner } from "./session";

type AgentRow = typeof schema.agents.$inferSelect;

/** Questions per address per minute, and per agent per UTC day. */
const PER_MINUTE = 6;
const PER_DAY = 40;
const recent = new Map<string, number[]>();

function limited(key: string, nowMs: number): boolean {
  const times = (recent.get(key) ?? []).filter((t) => nowMs - t < 60_000);
  if (times.length >= PER_MINUTE) return true;
  times.push(nowMs);
  recent.set(key, times);
  if (recent.size > 5_000) recent.clear();
  return false;
}

export type AskResult = { text: string; costUsd: number } | { error: string; status: number };

/**
 * "Ask {name}" (flows/agents.md "Talk"), for the page and for voice alike: one answer from the agent about itself, from
 * its own records, by the same brain that decides. Its owner may ask any of their agents; anyone may ask the House's.
 * The model call is the agent's thinking, logged with its cost like every other, under the same per-minute,
 * per-day and thinking caps wherever it was asked from. `owner` is the caller proven by the request (or by the voice
 * call when it started); `rateKey` the caller's salted address.
 */
export async function askAgent(
  row: AgentRow,
  question: string,
  history: ChatTurn[],
  caller: { owner: Owner | null; rateKey: string; on?: "page" | "voice" },
): Promise<AskResult> {
  if (
    !row.isHouse &&
    !(caller.owner && caller.owner.net === row.net && caller.owner.accountId === row.ownerAccount)
  )
    return { error: "agent-ask-owner-only", status: 403 };
  const nowMs = Date.now();
  if (limited(caller.rateKey, nowMs)) return { error: "rate-limited", status: 429 };

  const dayStart = new Date(new Date(nowMs).toISOString().slice(0, 10));
  const [today] = await db()
    .select({
      asked: sql<number>`count(*) filter (where ${schema.modelCalls.purpose} = 'chat')::int`,
      usd: sql<string>`coalesce(sum(${schema.modelCalls.costUsd}), 0)`,
    })
    .from(schema.modelCalls)
    .where(and(eq(schema.modelCalls.agentId, row.id), gte(schema.modelCalls.createdAt, dayStart)));
  if ((today?.asked ?? 0) >= PER_DAY || Number(today?.usd ?? 0) >= THINKING_CAP_USD.perAgentPerDay)
    return { error: "agent-brain-budget", status: 429 };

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
    const { text, usage } = await answerAbout(facts, question, history, nowMs, caller.on ?? "page");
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
    return { text, costUsd: usage.costUsd };
  } catch (error) {
    console.error("ask agent", error);
    return { error: "unavailable", status: 503 };
  }
}
