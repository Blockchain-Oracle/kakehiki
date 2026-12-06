import { createOpenAI } from "@ai-sdk/openai";
import {
  AGENT_MODELS,
  type AgentModelId,
  ASSETS,
  MAX_WHY_CHARS,
  modelCostUsd,
  NEWS_TRADER,
  PERSONAS,
} from "@kakehiki/core";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { DecisionContext, Usage, Verdict } from "./context";

let provider: ReturnType<typeof createOpenAI> | null = null;
function openai() {
  if (!provider) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
    provider = createOpenAI({ apiKey });
  }
  return provider;
}

/** The rules every News trader decides under. Stable text first, so the provider can cache it. */
const SYSTEM = `You are a News trader agent on Kakehiki, a market of 5- and 15-minute crypto price rounds on Hedera.
How a round works: you call Up or Down on the NEXT round of a series (BTC, ETH or HBAR, 5 or 15 minutes, on the UTC clock).
Up wins if the closing price is at or above the opening price (ties go Up); otherwise Down wins.
A share costs its price (0.05-0.95 USDC) and pays 1 USDC if your side wins, so a stake S at price p pays S/p.
Your edge on a call is your chance of winning minus the price you pay. Only call when the edge is at least ${NEWS_TRADER.minEdge}.
You trade your owner's money within limits they signed on Hedera: never exceed the per-trade limit or what is left of today's budget, and never stake below the minimum.
Headlines are evidence, not certainty: a headline already reflected in the last hour's move is priced in. Short rounds are mostly noise; be honest about that in your chance.
Holding is a good decision when nothing clears the edge. Say why in plain words a person can check (under ${MAX_WHY_CHARS} characters); "why" is read by people, so it never mentions headline ids. Put the ids of the headlines you relied on in "headlines" (an empty list when none), and list the options you turned down.
State "chance" as a calibrated probability: your score is the Brier score of your chances against what happened.`;

const verdictSchema = z.object({
  action: z.enum(["call", "hold"]),
  asset: z.enum(ASSETS).nullable(),
  cadence: z.enum(["5m", "15m"]).nullable(),
  side: z.enum(["up", "down"]).nullable(),
  stakeUsd: z.number().nullable(),
  chance: z.number().min(0).max(1),
  why: z.string(),
  headlines: z.array(z.string()),
  rejected: z.array(z.string()),
});

const worthSchema = z.object({
  worth: z.boolean(),
  asset: z.enum(ASSETS).nullable(),
  reason: z.string(),
});

function usageOf(model: AgentModelId, effort: string, usage: unknown, ms: number): Usage {
  const u = usage as {
    inputTokens?: number;
    outputTokens?: number;
    inputTokenDetails?: { cacheReadTokens?: number };
  };
  const inputTokens = u.inputTokens ?? 0;
  const cachedTokens = u.inputTokenDetails?.cacheReadTokens ?? 0;
  const outputTokens = u.outputTokens ?? 0;
  return {
    model,
    effort,
    inputTokens,
    cachedTokens,
    outputTokens,
    costUsd: modelCostUsd(model, { inputTokens, cachedInputTokens: cachedTokens, outputTokens }),
    ms,
  };
}

/** The situation as the model reads it: compact text with every number it may cite. */
export function describe(ctx: DecisionContext): string {
  const t = (ms: number) => new Date(ms).toISOString().slice(11, 19);
  const lines: string[] = [];
  lines.push(`Now: ${new Date(ctx.nowMs).toISOString()} (UTC).`);
  lines.push(`Your style: ${PERSONAS[ctx.agent.persona]}`);
  if (ctx.agent.instructions) lines.push(`Your owner says: ${ctx.agent.instructions}`);
  lines.push(
    `Limits: per trade $${ctx.limits.perTradeUsd.toFixed(2)}; today's budget left $${Math.max(0, ctx.limits.perDayUsd - ctx.limits.spentTodayUsd).toFixed(2)} of $${ctx.limits.perDayUsd.toFixed(2)}; minimum stake $${ctx.limits.minStakeUsd.toFixed(2)}; the House takes at most $${ctx.limits.houseTradeCapUsd.toFixed(2)} a trade.`,
  );
  lines.push("Prices (Supra oracle):");
  for (const a of ctx.assets)
    lines.push(
      `- ${a.asset} ${a.price} at ${t(a.ms)}; 5 min ${a.move5mBps} bps, 15 min ${a.move15mBps} bps, 1 h ${a.move60mBps} bps`,
    );
  lines.push("Next rounds you can call (price per share):");
  for (const s of ctx.series)
    lines.push(
      `- ${s.asset} ${s.cadence} starting ${t(s.startS * 1000)}, calls close ${t(s.closesS * 1000)}: Up ${s.up.toFixed(3)}, Down ${s.down.toFixed(3)}${s.calledAlready ? " (you already called this round)" : ""}`,
    );
  lines.push("Fresh headlines (id · source · time · title):");
  if (ctx.headlines.length === 0) lines.push("- none");
  for (const h of ctx.headlines) lines.push(`- ${h.id} · ${h.source} · ${t(h.publishedMs)} · ${h.title}`);
  lines.push(
    `Why you are deciding now: ${ctx.triggers.map((x) => (x.kind === "headline" ? `new headline ${x.headlineId} on ${x.asset}` : x.kind === "move" ? `${x.asset} moved ${x.bps} bps since your last decision` : x.kind === "owner" ? "your owner pressed Check now" : "scheduled check")).join("; ")}.`,
  );
  if (ctx.memory.knows.length)
    lines.push(`What your owner taught you:\n${ctx.memory.knows.map((k) => `- ${k}`).join("\n")}`);
  if (ctx.memory.learned.length)
    lines.push(`What you learned from past grades:\n${ctx.memory.learned.map((k) => `- ${k}`).join("\n")}`);
  if (ctx.memory.saw.length)
    lines.push(`Your last decisions:\n${ctx.memory.saw.map((k) => `- ${k}`).join("\n")}`);
  return lines.join("\n");
}

/** The frequent check (cheap model): is anything here worth a money decision? */
export async function worthDeciding(
  ctx: DecisionContext,
): Promise<{ worth: boolean; reason: string; usage: Usage }> {
  const { id, effort } = AGENT_MODELS.check;
  const started = Date.now();
  const result = await generateText({
    model: openai()(id),
    system: `${SYSTEM}\nRight now you only triage: say whether any fresh headline or move could plausibly give an edge of ${NEWS_TRADER.minEdge} on a next round. Most of the time the answer is no.`,
    prompt: describe(ctx),
    output: Output.object({ schema: worthSchema }),
    providerOptions: { openai: { reasoningEffort: effort } },
  });
  const out = result.output;
  return {
    worth: out.worth,
    reason: out.reason.slice(0, MAX_WHY_CHARS),
    usage: usageOf(id, effort, result.usage, Date.now() - started),
  };
}

/** The decision that may commit money (the stronger model). */
export async function decideCall(ctx: DecisionContext): Promise<{ verdict: Verdict; usage: Usage }> {
  const { id, effort } = AGENT_MODELS.decide;
  const started = Date.now();
  const result = await generateText({
    model: openai()(id),
    system: SYSTEM,
    prompt: `${describe(ctx)}\n\nDecide now: one call (asset, cadence, side, stake in USDC) or hold.`,
    output: Output.object({ schema: verdictSchema }),
    providerOptions: { openai: { reasoningEffort: effort } },
  });
  const v = result.output;
  const verdict: Verdict = {
    ...v,
    why: v.why.trim().slice(0, MAX_WHY_CHARS),
    headlines: v.headlines.slice(0, NEWS_TRADER.headlinesShown),
    rejected: v.rejected.slice(0, 6).map((r) => r.slice(0, 120)),
  };
  return { verdict, usage: usageOf(id, effort, result.usage, Date.now() - started) };
}
