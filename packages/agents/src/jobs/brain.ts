import { createOpenAI } from "@ai-sdk/openai";
import {
  AGENT_MODELS,
  type AgentModelId,
  MAX_WHY_CHARS,
  modelCostUsd,
  type Persona,
  personaLine,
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
  /** Its kind, for its style in its own job's terms. */
  kind: string;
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
    f.persona ? `Your style: ${personaLine(f.kind, f.persona)}` : "",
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

const GUARDIAN_SYSTEM = `You are a Liquidation guardian agent on Kakehiki, on Hedera. You watch your owner's loan on Morpho (USDC borrowed against HBAR) and, when its health falls under the trigger they signed, you repay part of the debt with their USDC or add their WHBAR as collateral, within the size per action and budget they signed on chain.
A rule has worked out what each option would do right now, already capped by their limits, funds and allowances. Pick one of those options, or hold if the facts give you a concrete reason (health already recovering on a fresh price, an option that would leave them worse off).
Think about where HBAR is heading: adding HBAR collateral while HBAR keeps falling buys less safety than repaying; repaying uses their dollars. Health under 1.00 means anyone can liquidate the loan now, so act unless nothing helps.
Say why in plain words a person can check (under ${MAX_WHY_CHARS} characters), naming the health before and after.`;

const guardianSchema = z.object({
  action: z.enum(["repay", "top_up", "hold"]),
  why: z.string(),
  headlines: z.array(z.string()),
});

export interface GuardianVerdict {
  action: "repay" | "top_up" | "hold";
  why: string;
  headlines: string[];
}

/** The guardian's choice between the rule's options (the stronger model). */
export async function decideGuardian(
  facts: JobFacts,
  position: { health: number; collateralHbar: number; debtUsd: number; trigger: number; target: number },
  options: {
    kind: "repay" | "top_up";
    usd: number;
    hbar: number;
    healthAfter: number;
    reachesTarget: boolean;
  }[],
  rulePick: "repay" | "top_up" | null,
): Promise<{ verdict: GuardianVerdict; usage: Usage }> {
  const { id, effort } = AGENT_MODELS.decide;
  const started = Date.now();
  const listed = options
    .map((o) =>
      o.kind === "repay"
        ? `- repay: $${o.usd.toFixed(2)} of USDC, health to ${o.healthAfter.toFixed(2)}${o.reachesTarget ? "" : " (short of the target)"}`
        : `- top_up: ${o.hbar.toFixed(2)} WHBAR ($${o.usd.toFixed(2)}) as collateral, health to ${o.healthAfter.toFixed(2)}${o.reachesTarget ? "" : " (short of the target)"}`,
    )
    .join("\n");
  const result = await generateText({
    model: openai()(id),
    system: GUARDIAN_SYSTEM,
    prompt: `${factsText(facts)}\n\nThe loan: ${position.collateralHbar.toFixed(2)} HBAR collateral, $${position.debtUsd.toFixed(2)} owed, health ${position.health.toFixed(2)}; your owner's trigger ${position.trigger.toFixed(2)}, target ${position.target.toFixed(2)}.\nOptions now:\n${listed || "- none"}\nThe rule would ${rulePick ?? "hold"}.\n\nDecide now.`,
    output: Output.object({ schema: guardianSchema }),
    providerOptions: { openai: { reasoningEffort: effort } },
  });
  const v = result.output;
  return {
    verdict: { ...v, why: v.why.trim().slice(0, MAX_WHY_CHARS), headlines: v.headlines.slice(0, 6) },
    usage: usageOf(id, effort, result.usage, Date.now() - started),
  };
}

const TREASURY_SYSTEM = `You are a Treasury agent on Kakehiki, on Hedera. You watch a treasury several owners hold together (a Hedera account whose key is a threshold of theirs) and keep its mix of HBAR and USDC near the share of USDC they set. You never move the money: you propose a swap as a Hedera scheduled transaction, and it runs only once enough owners sign it.
A rule has found the swap that brings the mix back toward the target, already capped by the owners' max move and the HBAR the treasury keeps for fees. Its minimum out is fixed now at the oracle price less 1%, and the owners have 24 hours to sign. Propose it, or hold if the facts give you a concrete reason to wait (a sharp move under way that would likely leave the swap under its minimum by the time the owners sign, or news that makes this the wrong moment).
Say why in plain words an owner can check before signing (under ${MAX_WHY_CHARS} characters), naming the USDC share before and after.`;

const treasurySchema = z.object({
  action: z.enum(["propose", "hold"]),
  why: z.string(),
  headlines: z.array(z.string()),
});

export interface TreasuryVerdict {
  action: "propose" | "hold";
  why: string;
  headlines: string[];
}

/** The Treasury agent's call on the rule's swap (the stronger model): propose it to the owners, or hold. */
export async function decideTreasury(
  facts: JobFacts,
  mix: {
    hbar: number;
    usdc: number;
    totalUsd: number;
    sharePct: number;
    targetPct: number;
    driftPct: number;
  },
  swap: { from: "HBAR" | "USDC"; usd: number; hbar: number; shareAfter: number },
): Promise<{ verdict: TreasuryVerdict; usage: Usage }> {
  const { id, effort } = AGENT_MODELS.decide;
  const started = Date.now();
  const what =
    swap.from === "HBAR"
      ? `swap ${swap.hbar.toFixed(2)} HBAR ($${swap.usd.toFixed(2)}) for USDC`
      : `swap $${swap.usd.toFixed(2)} of USDC for about ${swap.hbar.toFixed(2)} HBAR`;
  const result = await generateText({
    model: openai()(id),
    system: TREASURY_SYSTEM,
    prompt: `${factsText(facts)}\n\nThe treasury: ${mix.hbar.toFixed(2)} HBAR and $${mix.usdc.toFixed(2)} USDC, $${mix.totalUsd.toFixed(2)} in all; USDC is ${mix.sharePct.toFixed(1)}%. The owners' target is ${mix.targetPct}% USDC, acting when it drifts ${mix.driftPct} points either way.\nThe rule would propose: ${what}, bringing USDC to ${swap.shareAfter.toFixed(1)}%.\n\nDecide now.`,
    output: Output.object({ schema: treasurySchema }),
    providerOptions: { openai: { reasoningEffort: effort } },
  });
  const v = result.output;
  return {
    verdict: { ...v, why: v.why.trim().slice(0, MAX_WHY_CHARS), headlines: v.headlines.slice(0, 6) },
    usage: usageOf(id, effort, result.usage, Date.now() - started),
  };
}
