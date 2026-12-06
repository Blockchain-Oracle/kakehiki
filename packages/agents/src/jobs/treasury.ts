/**
 * The Treasury agent's rule (flows/defi-jobs.md §4, acceptance/S06.md row 10): the treasury's mix of HBAR and USDC
 * against its owners' target, and when the USDC share has drifted past their trigger, the swap that brings it back,
 * capped by their max move per proposal and never touching the HBAR the treasury keeps for fees. A USDC → HBAR swap
 * needs the treasury's allowance to the router first: when it's short, the rule proposes that allowance instead.
 * The agent only ever proposes; the owners sign or don't.
 */

export interface TreasuryTerms {
  targetUsdcPct: number;
  driftPct: number;
  maxMoveUsd: number;
  /** HBAR the treasury keeps for the fees of what its owners execute. */
  keepHbar: number;
  /** A smaller move isn't worth a proposal's fee. */
  minMoveUsd: number;
  /** The allowance it proposes when the router's is short, in dollars. */
  allowanceUsd: number;
  /** What its owner's day cap and total budget still allow its swaps to move (proposals waiting or executed). */
  dayLeftUsd?: number;
  budgetLeftUsd?: number;
}

export interface TreasuryState {
  hbar: number;
  usdc: number;
  usdPerHbar: number;
  /** The treasury's USDC allowance to the swap router, in dollars. */
  usdcAllowed: number;
}

export type TreasuryPick =
  | {
      kind: "swap";
      from: "HBAR" | "USDC";
      /** The dollar value moved, at the quote. */
      usd: number;
      /** HBAR in (from HBAR) or about what comes out (from USDC). */
      hbar: number;
      /** USDC in (from USDC) or about what comes out (from HBAR). */
      usdc: number;
      /** The USDC share once it runs, at the quote. */
      shareAfter: number;
      /** What reaching the target would take, before any cap. */
      needUsd: number;
      cappedBy: Cap | null;
    }
  | { kind: "allowance"; usd: number; forSwapUsd: number };

type Cap = "max-move" | "keep-hbar" | "usdc-held" | "day" | "budget";

export interface TreasuryPlan {
  totalUsd: number;
  /** USDC's share of the treasury, in percent (null when it's empty). */
  sharePct: number | null;
  /** How far the share is from the target, in points: positive when it holds too much USDC. */
  driftPts: number;
  pick: TreasuryPick | null;
  why: string;
  /**
   * Why it won't propose: `treasury-in-band`, `treasury-empty`, `treasury-keep-hbar`, `treasury-move-small`, or its
   * owner's caps, `agent-limit-day` and `agent-budget-used`.
   */
  condition: string | null;
  checks: { name: string; limit: string; value: string; pass: boolean }[];
}

const usd2 = (x: number) => `$${x.toFixed(2)}`;
const pct = (x: number) => `${x.toFixed(1)}%`;
const floorCent = (x: number) => Math.floor(x * 100 + 1e-9) / 100;

/** The mix now, and the proposal the rule would make (or why none). */
export function planTreasury(terms: TreasuryTerms, s: TreasuryState): TreasuryPlan {
  const hbarUsd = s.hbar * s.usdPerHbar;
  const total = hbarUsd + s.usdc;
  if (!(total > 0) || !(s.usdPerHbar > 0)) {
    return {
      totalUsd: 0,
      sharePct: null,
      driftPts: 0,
      pick: null,
      why: "The treasury holds nothing to rebalance yet",
      condition: "treasury-empty",
      checks: [],
    };
  }
  const share = (s.usdc / total) * 100;
  const drift = share - terms.targetUsdcPct;
  const past = Math.abs(drift) >= terms.driftPct;
  const mix = `USDC is ${pct(share)} of ${usd2(total)}`;
  const trigger = {
    name: "USDC share vs your target",
    limit: `${terms.targetUsdcPct}% ± ${terms.driftPct}`,
    value: pct(share),
    pass: past,
  };
  if (!past) {
    return {
      totalUsd: total,
      sharePct: share,
      driftPts: drift,
      pick: null,
      why: `${mix}: within ${terms.driftPct} points of your ${terms.targetUsdcPct}% target, nothing to propose`,
      condition: "treasury-in-band",
      checks: [trigger],
    };
  }
  const need = (Math.abs(drift) / 100) * total;
  const sellHbar = drift < 0;
  // Selling HBAR never dips into what the treasury keeps for fees; buying it spends only the USDC it holds.
  const room = sellHbar ? Math.max(0, s.hbar - terms.keepHbar) * s.usdPerHbar : s.usdc;
  const caps: [number, Cap][] = [
    [terms.maxMoveUsd, "max-move"],
    [room, sellHbar ? "keep-hbar" : "usdc-held"],
    [Math.max(0, terms.dayLeftUsd ?? Number.POSITIVE_INFINITY), "day"],
    [Math.max(0, terms.budgetLeftUsd ?? Number.POSITIVE_INFINITY), "budget"],
  ];
  let usd = need;
  let cappedBy: Cap | null = null;
  for (const [cap, name] of caps) {
    if (cap < usd) {
      usd = cap;
      cappedBy = name;
    }
  }
  usd = floorCent(Math.max(0, usd));
  const hbarAfter = sellHbar ? s.hbar - usd / s.usdPerHbar : s.hbar + usd / s.usdPerHbar;
  const checks = [
    trigger,
    {
      name: "max move",
      limit: usd2(terms.maxMoveUsd),
      value: usd2(usd),
      pass: usd <= terms.maxMoveUsd + 1e-6,
    },
    ...(terms.dayLeftUsd !== undefined
      ? [
          {
            name: "left today",
            limit: usd2(terms.dayLeftUsd),
            value: usd2(usd),
            pass: usd <= terms.dayLeftUsd + 1e-6,
          },
        ]
      : []),
    ...(terms.budgetLeftUsd !== undefined
      ? [
          {
            name: "budget left",
            limit: usd2(terms.budgetLeftUsd),
            value: usd2(usd),
            pass: usd <= terms.budgetLeftUsd + 1e-6,
          },
        ]
      : []),
    {
      name: "HBAR kept for fees",
      limit: `≥ ${terms.keepHbar} HBAR`,
      value: `${hbarAfter.toFixed(2)} HBAR`,
      pass: hbarAfter >= terms.keepHbar - 1e-9,
    },
  ];
  const direction = sellHbar
    ? `${(-drift).toFixed(1)} points under your ${terms.targetUsdcPct}% target`
    : `${drift.toFixed(1)} points over your ${terms.targetUsdcPct}% target`;
  if (usd < terms.minMoveUsd) {
    const why =
      cappedBy === "day"
        ? `${mix}, ${direction}, but its proposals today already reach your ${usd2(terms.dayLeftUsd ?? 0)} left for the day`
        : cappedBy === "budget"
          ? `${mix}, ${direction}, but its proposals have used its budget`
          : sellHbar && cappedBy === "keep-hbar"
            ? `${mix}, ${direction}, but it keeps ${terms.keepHbar} HBAR for fees and has too little HBAR above that to sell`
            : `${mix}, ${direction}, but a ${usd2(usd)} move is under the ${usd2(terms.minMoveUsd)} worth a proposal`;
    const condition =
      cappedBy === "day"
        ? "agent-limit-day"
        : cappedBy === "budget"
          ? "agent-budget-used"
          : sellHbar && cappedBy === "keep-hbar"
            ? "treasury-keep-hbar"
            : "treasury-move-small";
    return { totalUsd: total, sharePct: share, driftPts: drift, pick: null, why, condition, checks };
  }
  if (!sellHbar) {
    checks.push({
      name: "USDC allowance to the swap router",
      limit: `≥ ${usd2(usd)}`,
      value: usd2(s.usdcAllowed),
      pass: s.usdcAllowed + 1e-6 >= usd,
    });
    if (s.usdcAllowed + 1e-6 < usd) {
      const allowance = Math.max(terms.allowanceUsd, Math.ceil(usd));
      return {
        totalUsd: total,
        sharePct: share,
        driftPts: drift,
        pick: { kind: "allowance", usd: allowance, forSwapUsd: usd },
        why: `${mix}, ${direction}: to swap USDC for HBAR the owners first let the swap router spend up to ${usd2(allowance)} of its USDC`,
        condition: null,
        checks,
      };
    }
  }
  const shareAfter = ((sellHbar ? s.usdc + usd : s.usdc - usd) / total) * 100;
  const what = sellHbar
    ? `swap ${(usd / s.usdPerHbar).toFixed(2)} HBAR (${usd2(usd)}) for USDC`
    : `swap ${usd2(usd)} of USDC for HBAR`;
  const capNote =
    cappedBy === "max-move"
      ? ` (capped at your ${usd2(terms.maxMoveUsd)} max move)`
      : cappedBy === "keep-hbar"
        ? ` (keeping ${terms.keepHbar} HBAR for fees)`
        : cappedBy === "usdc-held"
          ? " (all the USDC it holds)"
          : cappedBy === "day"
            ? " (what's left of your day cap)"
            : cappedBy === "budget"
              ? " (what's left of its budget)"
              : "";
  return {
    totalUsd: total,
    sharePct: share,
    driftPts: drift,
    pick: {
      kind: "swap",
      from: sellHbar ? "HBAR" : "USDC",
      usd,
      hbar: usd / s.usdPerHbar,
      usdc: usd,
      shareAfter,
      needUsd: need,
      cappedBy,
    },
    why: `${mix}, ${direction}: ${what}${capNote}, bringing USDC to ${pct(shareAfter)}`,
    condition: null,
    checks,
  };
}
