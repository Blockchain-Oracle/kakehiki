/**
 * The Liquidation guardian's rule (flows/defi-jobs.md §3): under the owner's trigger, what repaying with their USDC
 * or adding their WHBAR as collateral would each do, capped the way MorphoGuardian caps them (size per action, budget
 * left, what restores the target) and by what the owner holds and allowed. The model picks between the options the
 * rule found; the gate and the contract hold it to them.
 */
import { collateralToTarget, healthOf, repayToTarget } from "@kakehiki/core";

export type GuardianSource = "repay" | "collateral" | "both";

export interface GuardianTerms {
  trigger: number;
  target: number;
  perActionUsd: number;
  budgetLeftUsd: number;
  source: GuardianSource;
}

export interface GuardianState {
  collateralHbar: number;
  debtUsd: number;
  health: number;
  usdPerHbar: number;
  lltv: number;
  /** What the owner holds and allowed the guardian contract to take. */
  usdcHeld: number;
  usdcAllowed: number;
  whbarHeld: number;
  whbarAllowed: number;
}

export interface GuardianOption {
  kind: "repay" | "top_up";
  /** USDC repaid, or the dollar value of the WHBAR added. */
  usd: number;
  /** WHBAR added (top-up only). */
  hbar: number;
  healthAfter: number;
  /** What restoring the target would take, before any cap. */
  needUsd: number;
  reachesTarget: boolean;
  /** Why it's smaller than needed, when it is: per action, budget, the owner's funds or allowance. */
  cappedBy: "per-action" | "budget" | "funds" | "allowance" | null;
}

export interface GuardianPlan {
  /** Null when health is at or above the trigger, or nothing can be done. */
  pick: GuardianOption | null;
  options: GuardianOption[];
  liquidatable: boolean;
  why: string;
  /** `guardian-topup-short` when the pick can't reach the target; `guardian-cant-act` when nothing can be done. */
  condition: string | null;
  checks: { name: string; limit: string; value: string; pass: boolean }[];
}

const usd2 = (x: number) => `$${x.toFixed(2)}`;
// A repay is whole cents, so the record, the history and the budget read the same amount: the need rounds up to the
// cent (it still restores the target), a cap rounds down to it (it never asks for more than allowed).
const ceilCent = (x: number) => Math.ceil(x * 100 - 1e-9) / 100;
const floorCent = (x: number) => Math.floor(x * 100 + 1e-9) / 100;
const h2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : "∞");

function capOf(
  need: number,
  limits: { perAction: number; budget: number; funds: number; allowance: number },
): { value: number; by: GuardianOption["cappedBy"] } {
  const caps: [number, GuardianOption["cappedBy"]][] = [
    [limits.perAction, "per-action"],
    [limits.budget, "budget"],
    [limits.funds, "funds"],
    [limits.allowance, "allowance"],
  ];
  let value = need;
  let by: GuardianOption["cappedBy"] = null;
  for (const [cap, name] of caps) {
    if (cap < value) {
      value = cap;
      by = name;
    }
  }
  return { value: Math.max(0, value), by };
}

/** Both options as the contract would carry them out now, and the one the rule would pick. */
export function planGuardian(terms: GuardianTerms, s: GuardianState): GuardianPlan {
  const room = Math.min(terms.perActionUsd, terms.budgetLeftUsd);
  const needRepay = repayToTarget(s.collateralHbar, s.debtUsd, s.usdPerHbar, terms.target);
  const repay = capOf(ceilCent(needRepay), {
    perAction: terms.perActionUsd,
    budget: terms.budgetLeftUsd,
    funds: s.usdcHeld,
    allowance: s.usdcAllowed,
  });
  const repayUsd = floorCent(repay.value);
  const needHbar = collateralToTarget(s.collateralHbar, s.debtUsd, s.usdPerHbar, terms.target);
  const topUp = capOf(needHbar * s.usdPerHbar, {
    perAction: terms.perActionUsd,
    budget: terms.budgetLeftUsd,
    funds: s.whbarHeld * s.usdPerHbar,
    allowance: s.whbarAllowed * s.usdPerHbar,
  });
  const topUpHbar = Math.floor((topUp.value / s.usdPerHbar) * 1e8) / 1e8;
  const options: GuardianOption[] = [];
  if (terms.source !== "collateral" && repayUsd > 0) {
    const after = healthOf(s.collateralHbar, s.debtUsd - repayUsd, s.usdPerHbar, s.lltv);
    options.push({
      kind: "repay",
      usd: repayUsd,
      hbar: 0,
      healthAfter: after,
      needUsd: needRepay,
      reachesTarget: after >= terms.target - 0.005,
      cappedBy: repay.by,
    });
  }
  if (terms.source !== "repay" && topUpHbar > 0) {
    const after = healthOf(s.collateralHbar + topUpHbar, s.debtUsd, s.usdPerHbar, s.lltv);
    options.push({
      kind: "top_up",
      usd: topUpHbar * s.usdPerHbar,
      hbar: topUpHbar,
      healthAfter: after,
      needUsd: needHbar * s.usdPerHbar,
      reachesTarget: after >= terms.target - 0.005,
      cappedBy: topUp.by,
    });
  }
  const liquidatable = s.health < 1;
  // The one that lifts health most, counted up to the target (both reaching it is a tie, whatever the rounding);
  // on a tie, repaying: it lowers what a falling HBAR can take.
  const lift = (o: GuardianOption) => (o.reachesTarget ? terms.target : o.healthAfter);
  const ranked = [...options].sort((a, b) => lift(b) - lift(a) || (a.kind === "repay" ? -1 : 1));
  let pick: GuardianOption | null = ranked[0] ?? null;
  // Under 1.00 only an action that lifts health above 1.00 is worth sending: anything less is liquidated anyway.
  if (pick && liquidatable && pick.healthAfter <= 1) pick = null;
  const checks = [
    {
      name: "health vs your trigger",
      limit: `< ${h2(terms.trigger)}`,
      value: h2(s.health),
      pass: s.health < terms.trigger,
    },
    {
      name: "per action",
      limit: usd2(terms.perActionUsd),
      value: pick ? usd2(pick.usd) : "—",
      pass: !pick || pick.usd <= terms.perActionUsd + 1e-6,
    },
    {
      name: "budget left",
      limit: usd2(terms.budgetLeftUsd),
      value: pick ? usd2(pick.usd) : "—",
      pass: !pick || pick.usd <= terms.budgetLeftUsd + 1e-6,
    },
    // Only the funds it may use: a repay-only guard never reads WHBAR, a collateral-only one never USDC.
    ...(terms.source !== "collateral"
      ? [
          {
            name: "your USDC · allowed",
            limit: usd2(needRepay),
            value: `${usd2(s.usdcHeld)} · ${usd2(s.usdcAllowed)}`,
            pass: Math.min(s.usdcHeld, s.usdcAllowed) >= Math.min(needRepay, room),
          },
        ]
      : []),
    ...(terms.source !== "repay"
      ? [
          {
            name: "your WHBAR · allowed",
            limit: `${needHbar.toFixed(2)} WHBAR`,
            value: `${s.whbarHeld.toFixed(2)} · ${s.whbarAllowed.toFixed(2)}`,
            pass:
              Math.min(s.whbarHeld, s.whbarAllowed) * s.usdPerHbar >= Math.min(needHbar * s.usdPerHbar, room),
          },
        ]
      : []),
  ];
  if (!pick) {
    return {
      pick: null,
      options,
      liquidatable,
      why: liquidatable
        ? `Health ${h2(s.health)} is under 1.00 and nothing within your limits lifts it above: add collateral or repay now`
        : `Health ${h2(s.health)} is under your ${h2(terms.trigger)} trigger, but there's nothing to act with: add USDC or WHBAR and its allowance, or budget`,
      condition: "guardian-cant-act",
      checks,
    };
  }
  const what =
    pick.kind === "repay"
      ? `repay ${usd2(pick.usd)} of your ${usd2(s.debtUsd)} debt`
      : `add ${pick.hbar.toFixed(2)} WHBAR (${usd2(pick.usd)}) as collateral`;
  const short = !pick.reachesTarget;
  return {
    pick,
    options,
    liquidatable,
    why: `Health ${h2(s.health)} is under your ${h2(terms.trigger)} trigger: ${what} lifts it to ${h2(pick.healthAfter)}${short ? ` (short of ${h2(terms.target)}: capped by ${pick.cappedBy ?? "the market"})` : ""}`,
    condition: short ? "guardian-topup-short" : null,
    checks,
  };
}
