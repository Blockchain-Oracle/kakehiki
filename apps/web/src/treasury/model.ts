import type { CancelBy, ProposalMove, ProposalState } from "@kakehiki/core";
import { TREASURY_FMT as F, TREASURY_COPY as T } from "@/copy/treasury";
import { formatHbar, formatUsdc } from "@/format";
import type { ProposalView, TreasuryView } from "./api";

const TINYBARS = 1e8;
const USDC_UNITS = 1e6;

/** A treasury's holdings in dollars, at the oracle's price; null while the price is unknown. */
export function holdingsOf(b: TreasuryView["balances"]): { hbar: number; usdc: number; usd: number | null } {
  const hbar = Number(b.tinybars) / TINYBARS;
  const usdc = b.usdcUnits ? Number(b.usdcUnits) / USDC_UNITS : 0;
  return { hbar, usdc, usd: b.usdPerHbar === null ? null : hbar * b.usdPerHbar + usdc };
}

/** The share of its value in USDC (0–100), or null without a price or any value. */
export function usdcShare(b: TreasuryView["balances"]): number | null {
  const v = holdingsOf(b);
  if (v.usd === null || v.usd <= 0) return null;
  return (v.usdc / v.usd) * 100;
}

/** The move in one sentence, from what the chain says it does; `name` turns an account into words. */
export function moveLine(move: ProposalMove, name: (id: string) => string = (id) => id): string {
  switch (move.kind) {
    case "hbar":
      return T.move.hbar(formatHbar(BigInt(move.tinybars)), name(move.to));
    case "usdc":
      return T.move.usdc(formatUsdc(BigInt(move.units)), name(move.to));
    case "swap":
      return move.from === "HBAR"
        ? T.move.swapHbar(formatHbar(BigInt(move.amountIn)), formatUsdc(BigInt(move.minOut)))
        : T.move.swapUsdc(formatUsdc(BigInt(move.amountIn)), formatHbar(BigInt(move.minOut)));
    case "allowance":
      return T.move.allowance(formatUsdc(BigInt(move.units)));
    case "owners":
      return T.move.owners(move.keys.length, move.threshold);
    case "unknown":
      return T.move.unknown;
  }
}

/** Signatures still needed: an owner change needs the current threshold (the new key's is shown beside it). */
export function stillNeeded(view: Pick<TreasuryView, "threshold">, p: Pick<ProposalView, "signers">): number {
  return Math.max(0, view.threshold - p.signers.length);
}

/** An account as a row names it: "You" for the connected account, else its ID. */
export function who(id: string, you: string | null): string {
  return you && id === you ? T.new.you : id;
}

export function holderName(cancelBy: CancelBy): string {
  return cancelBy === "app" ? T.page.theApp : cancelBy;
}

export const STATE_TONE: Record<ProposalState, string> = {
  waiting: "bg-accent2 text-accent1-ink",
  executed: "bg-success-secondary text-success",
  failed: "bg-critical-secondary text-critical",
  expired: "bg-surface3 text-neutral2",
  cancelled: "bg-surface3 text-neutral2",
};

export function waitingFirst(proposals: readonly ProposalView[]): {
  waiting: ProposalView[];
  settled: ProposalView[];
} {
  return {
    waiting: proposals.filter((p) => p.state === "waiting").sort((a, b) => a.expiresAtMs - b.expiresAtMs),
    settled: proposals.filter((p) => p.state !== "waiting"),
  };
}

export { F as FMT };

/** A Treasury agent's band: its owners' target USDC share ± the drift that triggers a proposal, inside 0–100. */
export function bandOf(
  terms: { targetUsdcPct: number; driftPct: number } | null | undefined,
): { lo: number; hi: number } | null {
  if (!terms) return null;
  return {
    lo: Math.max(0, terms.targetUsdcPct - terms.driftPct),
    hi: Math.min(100, terms.targetUsdcPct + terms.driftPct),
  };
}
