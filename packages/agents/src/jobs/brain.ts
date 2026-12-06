import { createOpenAI } from "@ai-sdk/openai";
import {
  AGENT_MODELS,
  type AgentModelId,
  MAX_WHY_CHARS,
  modelCostUsd,
  PERSONAS,
  type Persona,
} from "@kakehiki/core";
import { generateText, Output } from "ai";
import { z } from "zod";
import type { Usage } from "../news-trader/context";
import type { DcaPlanView, DcaProposal } from "./dca";
import type { OrderIntent } from "./orders";
import type { HbarStats } from "./stats";

let provider: ReturnType<typeof createOpenAI> | null = null;
function openai() {
  if (!provider) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
    provider = createOpenAI({ apiKey });
  }
  return provider;
}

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

export interface JobFacts {
  name: string;
  persona: Persona | null;
  instructions: string;
  /** dollars per HBAR, Chainlink's (the contracts' floor). */
  oraclePrice: number;
  poolPrice: number;
  gapBps: number;
  stats: HbarStats;
  /** Fresh HBAR headlines: id · source · time · title. */
  headlines: { id: string; source: string; publishedMs: number; title: string }[];
  knows: string[];
  learned: string[];
  saw: string[];
  nowMs: number;
}

function factsText(f: JobFacts): string {
  const t = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");
  const lines = [
    `Now: ${t(f.nowMs)} UTC. You are ${f.name}.`,
    f.persona ? `Your style: ${PERSONAS[f.persona]}` : "",
    f.instructions ? `Your owner says: ${f.instructions}` : "",
    `HBAR: $${f.oraclePrice.toFixed(5)} by Chainlink; the SaucerSwap pool at $${f.poolPrice.toFixed(5)} (${(f.gapBps / 100).toFixed(2)}% apart).`,
    `${f.stats.averageDays}-day average $${f.stats.average.toFixed(5)}; last hour ${(f.stats.move1hBps / 100).toFixed(2)}%, last 24 h ${(f.stats.move24hBps / 100).toFixed(2)}%; hourly volatility ${(f.stats.vol24h * 100).toFixed(2)}% today vs ${(f.stats.volWindow * 100).toFixed(2)}% over the week (Coinbase hourly candles).`,
    "Fresh HBAR headlines (id · source · time · title):",
    ...(f.headlines.length
      ? f.headlines.map((h) => `- ${h.id} · ${h.source} · ${t(h.publishedMs)} · ${h.title}`)
      : ["- none"]),
  ];
  if (f.knows.length) lines.push(`What your owner taught you:\n${f.knows.map((k) => `- ${k}`).join("\n")}`);
  if (f.learned.length) lines.push(`What you learned:\n${f.learned.map((k) => `- ${k}`).join("\n")}`);
  if (f.saw.length) lines.push(`Your last decisions:\n${f.saw.map((k) => `- ${k}`).join("\n")}`);
  return lines.filter(Boolean).join("\n");
}

const DCA_SYSTEM = `You are a Smart DCA agent on Kakehiki, on Hedera. Once a period you buy HBAR with your owner's USDC, sized between bounds they signed on chain, or you skip.
A rule has already sized this period's buy from where HBAR stands against its 7-day average and how volatile the last day was. Follow it unless the facts give you a concrete reason not to (a headline that changes the picture, a move the average hasn't caught up with).
You may choose any multiple of the base inside the owner's bounds, or skip. The contract refuses anything outside the bounds and swaps at no worse than Chainlink's price less 1%.
Say why in plain words a person can check (under ${MAX_WHY_CHARS} characters), naming the numbers you used.`;

const dcaSchema = z.object({
  action: z.enum(["buy", "skip"]),
  multiple: z.number(),
  why: z.string(),
  headlines: z.array(z.string()),
});

export interface DcaVerdict {
  action: "buy" | "skip";
  multiple: number;
  why: string;
  headlines: string[];
}

/** The decision for this period's buy (the stronger model), with the rule's proposal in front of it. */
export async function decideDca(
  facts: JobFacts,
  plan: DcaPlanView,
  proposal: DcaProposal,
): Promise<{ verdict: DcaVerdict; usage: Usage }> {
  const { id, effort } = AGENT_MODELS.decide;
  const started = Date.now();
  const result = await generateText({
    model: openai()(id),
    system: DCA_SYSTEM,
    prompt: `${factsText(facts)}\n\nYour plan: base $${plan.baseUsd.toFixed(2)}, bounds ${plan.minMul}×–${plan.maxMul}×, floor $${plan.floorUsd.toFixed(2)}, budget left $${plan.budgetLeftUsd.toFixed(2)}.\nThe rule says: ${proposal.action} ${proposal.mul.toFixed(2)}× ($${proposal.usd.toFixed(2)}) because ${proposal.why}.\n\nDecide this period's buy now.`,
    output: Output.object({ schema: dcaSchema }),
    providerOptions: { openai: { reasoningEffort: effort } },
  });
  const v = result.output;
  return {
    verdict: { ...v, why: v.why.trim().slice(0, MAX_WHY_CHARS), headlines: v.headlines.slice(0, 6) },
    usage: usageOf(id, effort, result.usage, Date.now() - started),
  };
}

const ORDERS_SYSTEM = `You are an Order manager agent on Kakehiki, on Hedera. You keep limit orders between HBAR and USDC on an order vault for your owner: a buy under HBAR's price and/or a sell over it, at distances they chose, moved when the price drifts.
A rule proposes the orders to place, move or cancel now. You may go ahead, hold this time, or widen every distance by up to the extra the owner allows (for a volatile hour or a headline that could swing the price).
Funds sit in the vault until an order fills or is cancelled; every fill gets at least the order's price. Say why in plain words a person can check (under ${MAX_WHY_CHARS} characters).`;

const ordersSchema = z.object({
  go: z.boolean(),
  widenBps: z.number().int(),
  why: z.string(),
  headlines: z.array(z.string()),
});

export interface OrdersVerdict {
  go: boolean;
  widenBps: number;
  why: string;
  headlines: string[];
}

export async function decideOrders(
  facts: JobFacts,
  intents: OrderIntent[],
  maxWidenBps: number,
): Promise<{ verdict: OrdersVerdict; usage: Usage }> {
  const { id, effort } = AGENT_MODELS.decide;
  const started = Date.now();
  const listed = intents
    .map((i) =>
      i.kind === "place"
        ? `- place a ${i.side} at $${i.limit.toFixed(5)} for $${i.sizeUsd.toFixed(2)}: ${i.why}`
        : i.kind === "move"
          ? `- move order #${i.id} (${i.side}) from $${i.from.toFixed(5)} to $${i.limit.toFixed(5)}: ${i.why}`
          : `- cancel order #${i.id} (${i.side}): ${i.why}`,
    )
    .join("\n");
  const result = await generateText({
    model: openai()(id),
    system: ORDERS_SYSTEM,
    prompt: `${factsText(facts)}\n\nThe rule proposes:\n${listed}\nYou may widen distances by 0 to ${maxWidenBps} basis points.\n\nDecide now.`,
    output: Output.object({ schema: ordersSchema }),
    providerOptions: { openai: { reasoningEffort: effort } },
  });
  const v = result.output;
  return {
    verdict: {
      go: v.go,
      widenBps: Math.max(0, Math.min(maxWidenBps, Math.round(v.widenBps))),
      why: v.why.trim().slice(0, MAX_WHY_CHARS),
      headlines: v.headlines.slice(0, 6),
    },
    usage: usageOf(id, effort, result.usage, Date.now() - started),
  };
}
