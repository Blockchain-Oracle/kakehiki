import { SMART_DCA } from "@kakehiki/core";
import type { HbarStats } from "./stats";

/** A plan as DcaScheduler holds it, in dollars. */
export interface DcaPlanView {
  baseUsd: number;
  minMul: number;
  maxMul: number;
  budgetLeftUsd: number;
  floorUsd: number;
}

export interface DcaCheck {
  name: string;
  limit: string;
  value: string;
  pass: boolean;
}

/** What the rule says for this period's buy: a size and the plain reasons behind it. */
export interface DcaProposal {
  action: "buy" | "skip";
  mul: number;
  usd: number;
  /** HBAR against its average, in percent (negative: under it). */
  offAveragePct: number;
  volatility: "calm" | "normal" | "high";
  why: string;
  condition: string | null;
  checks: DcaCheck[];
}

const pct = (x: number) => `${x >= 0 ? "" : "−"}${Math.abs(x).toFixed(1)}%`;

/**
 * The sizing rule (flows/defi-jobs.md §1): base × (1 − slope × how far HBAR is over its 7-day average), times 0.8 when
 * the last day is unusually volatile, within the owner's bounds and what's left of the budget. Under the owner's floor
 * it skips. `price` is the oracle's (what the contract's floor uses), not the candle's.
 */
export function sizeBuy(plan: DcaPlanView, stats: HbarStats, price: number): DcaProposal {
  const off = (price - stats.average) / stats.average;
  const ratio = stats.volWindow > 0 ? stats.vol24h / stats.volWindow : 1;
  const volatility: DcaProposal["volatility"] =
    ratio >= SMART_DCA.highVolRatio ? "high" : ratio <= 0.6 ? "calm" : "normal";
  let raw = 1 - SMART_DCA.slope * off;
  if (volatility === "high") raw *= SMART_DCA.highVolFactor;
  const mul = Math.min(plan.maxMul, Math.max(plan.minMul, raw));
  const usd = Math.min(plan.baseUsd * mul, plan.budgetLeftUsd);
  const where = `HBAR is ${Math.abs(off * 100).toFixed(1)}% ${off < 0 ? "under" : "over"} its ${stats.averageDays}-day average`;
  const checks: DcaCheck[] = [
    {
      name: `against the ${stats.averageDays}-day average`,
      limit: `$${stats.average.toFixed(5)}`,
      value: `$${price.toFixed(5)} (${pct(off * 100)})`,
      pass: true,
    },
    {
      name: "volatility (last day vs week)",
      limit: `< ${SMART_DCA.highVolRatio}×`,
      value: `${ratio.toFixed(2)}× · ${volatility}`,
      pass: volatility !== "high",
    },
    {
      name: "size within your bounds",
      limit: `${plan.minMul}×–${plan.maxMul}× of $${plan.baseUsd.toFixed(2)}`,
      value: `${mul.toFixed(2)}× = $${usd.toFixed(2)}`,
      pass: raw >= plan.minMul && raw <= plan.maxMul,
    },
    {
      name: "budget left",
      limit: `$${plan.budgetLeftUsd.toFixed(2)}`,
      value: `$${usd.toFixed(2)}`,
      pass: usd <= plan.budgetLeftUsd,
    },
  ];
  const floorOk = usd >= plan.floorUsd && usd >= plan.baseUsd * plan.minMul - 1e-9;
  checks.push({
    name: "your floor",
    limit: `≥ $${plan.floorUsd.toFixed(2)}`,
    value: `$${usd.toFixed(2)}`,
    pass: floorOk,
  });
  if (!floorOk) {
    return {
      action: "skip",
      mul,
      usd,
      offAveragePct: off * 100,
      volatility,
      why: `Skipped · ${where}; the rule's ${mul.toFixed(2)}× is $${usd.toFixed(2)}, under your $${plan.floorUsd.toFixed(2)} floor`,
      condition: "dca-under-floor",
      checks,
    };
  }
  return {
    action: "buy",
    mul,
    usd,
    offAveragePct: off * 100,
    volatility,
    why: `${mul.toFixed(2)}× base · ${where}, volatility ${volatility}`,
    condition: null,
    checks,
  };
}
