import { type Condition, condition, MARKET, type Network } from "@kakehiki/core";
import type { LiveStatus } from "@/server/live-hub";
import type { Readiness } from "@/wallet/readiness";
import { formatUsdc } from "./format";
import type { SideQuote } from "./model";

/**
 * The ticket's rules, pure: the vault's limits in dollars, the most the House can take on a side, what the amount
 * field says as you type, and the one button's label (the ladder in flows/trade.md). The contract refuses with the same
 * conditions; this only says it first.
 */

export type Side = "up" | "down";
export type Lane = "live" | "next";

const USDC = 1e6;

export interface Limits {
  minStake: number;
  perTrade: number;
  perPosition: number;
  /** What the vault can still put at risk across every round (its open-risk cap less what's open). */
  openRoom: number;
}

export function limitsOf(status: LiveStatus | null): Limits | null {
  const v = status?.vault;
  if (!v) return null;
  return {
    minStake: Number(v.limits.minStake) / USDC,
    perTrade: Number(v.limits.perTrade) / USDC,
    perPosition: Number(v.limits.perPosition) / USDC,
    openRoom: Math.max(Number(v.limits.openRiskCap) - Number(v.openRisk), 0) / USDC,
  };
}

/** Cents down: what the House can take is never shown higher than it is. */
const centsDown = (dollars: number) => Math.floor(dollars * 100 + 1e-9) / 100;

/**
 * The largest stake the House takes on a side now, as RoundBook checks it. Next lane: the payout (stake ÷ price) within
 * the per-position cap and within the side's room plus the stake itself. Live lane: the payout at the limit price
 * (quote + 2¢) within the per-position cap, the side's room and the vault's open-risk room.
 */
export function houseRoom(lane: Lane, quote: SideQuote, limits: Limits): number {
  if (lane === "next") {
    const price = quote.price;
    return centsDown(Math.min(limits.perPosition * price, (quote.room * price) / Math.max(1 - price, 1e-9)));
  }
  const limit = Math.min(quote.price + MARKET.heldPriceSlack, MARKET.ceilingPrice);
  return centsDown(Math.min(limits.perPosition, quote.room, limits.openRoom) * limit);
}

/** Max: the smallest of your USDC, the per-trade cap and what the House can take on that side. */
export function maxStake(balance: number | null, limits: Limits, room: number | null): number {
  return centsDown(
    Math.min(balance ?? Number.POSITIVE_INFINITY, limits.perTrade, room ?? Number.POSITIVE_INFINITY),
  );
}

/** Cents up: a minimum is never shown lower than it is. */
const centsUp = (dollars: number) => Math.ceil(dollars * 100 - 1e-9) / 100;
/**
 * A limit in dollars, rounded the safe way to the cent: a floor up, a cap down. Its fix ("Use $0.59") sets this same
 * figure, so taking the fix always lands inside the limit (Max floors the same way).
 */
const atLeast = (n: number) => formatUsdc(BigInt(Math.round(centsUp(n) * USDC)));
const atMost = (n: number) => formatUsdc(BigInt(Math.round(centsDown(n) * USDC)));

/**
 * What the amount field says under itself as you type: the first limit the amount crosses, with its fix. The minimum,
 * the per-trade cap and your balance hold for either side, so they are checked before a side is chosen; what the
 * House can take is a side's own.
 */
export function amountCheck(input: {
  net: Network;
  amount: number;
  side: Side | null;
  limits: Limits;
  room: number | null;
  /** USDC you hold, in dollars; null while unknown or with no account (not checked then). */
  balance: number | null;
}): Condition | null {
  const { net, amount, limits, room, balance } = input;
  if (amount <= 0) return null;
  if (amount < limits.minStake - 1e-9) return condition("below-min", net, { min: atLeast(limits.minStake) });
  if (amount > limits.perTrade + 1e-9)
    return condition("over-per-trade", net, { cap: atMost(limits.perTrade) });
  if (input.side && room !== null && amount > room + 1e-9) {
    return condition("house-side-full", net, {
      left: atMost(room),
      side: input.side === "up" ? "Up" : "Down",
    });
  }
  if (balance !== null && amount > balance + 1e-9)
    return condition("balance-short", net, { balance: atMost(balance) });
  return null;
}

/** What the ticket's one button does. */
export type TicketButton =
  /** Opens the account panel to connect or start a test account. */
  | { kind: "connect"; label: string }
  /** Runs the condition's fix (switch network, activate, get HBAR). */
  | { kind: "fix"; label: string; condition: Condition }
  /** Can't go on; the condition (when there is one) is said under the button. */
  | { kind: "disabled"; label: string; condition: Condition | null }
  | { kind: "busy"; label: string }
  | { kind: "review"; label: string };

/**
 * The label ladder, first that applies: Get started → Switch to {network} → Reconnect HashPack → Activate account →
 * Get test HBAR / Add HBAR → Choose Up or Down → Enter an amount → the limit's own words → Not enough USDC → Prices
 * paused → Entries closed → Review. Allowing USDC and the spending limit are steps inside the review, not here.
 */
export function ladder(input: {
  labels: {
    getStarted: string;
    reconnecting: string;
    checking: string;
    reconnect: string;
    activate: string;
    chooseSide: string;
    enterAmount: string;
    notEnough: string;
    paused: string;
    callsPaused: string;
    closed: string;
    review: string;
  };
  hasAccount: boolean;
  restoring: boolean;
  /** Null while the account's readiness is read. */
  readiness: Readiness | null;
  side: Side | null;
  amount: number;
  check: Condition | null;
  stop: Condition | null;
  closed: Condition | null;
}): TicketButton {
  const { labels, readiness, stop } = input;
  // Mainnet before its vault: nothing below matters until the person is on a network that trades.
  if (stop?.id === "network-not-live") return { kind: "fix", label: stop.fixCopy ?? "", condition: stop };
  if (!input.hasAccount) {
    return input.restoring
      ? { kind: "busy", label: labels.reconnecting }
      : { kind: "connect", label: labels.getStarted };
  }
  if (!readiness) return { kind: "busy", label: labels.checking };
  if (readiness.blocker) {
    const label =
      readiness.blocker.id === "hashpack-reconnect" ? labels.reconnect : (readiness.blocker.fixCopy ?? "");
    return { kind: "fix", label, condition: readiness.blocker };
  }
  const active = readiness.steps.find((s) => s.id === "active");
  if (active && !active.done && active.condition) {
    const label =
      active.condition.id === "account-not-active" ? labels.activate : (active.condition.fixCopy ?? "");
    return { kind: "fix", label, condition: active.condition };
  }
  const fees = readiness.steps.find((s) => s.id === "fees");
  if (fees && !fees.done && fees.condition) {
    return { kind: "fix", label: fees.condition.fixCopy ?? "", condition: fees.condition };
  }
  // A stop holds every new call on the series: say so before anyone picks a side or types an amount.
  if (stop) {
    const oracle = stop.id === "oracle-stale" || stop.id === "oracle-diverged";
    return { kind: "disabled", label: oracle ? labels.paused : labels.callsPaused, condition: stop };
  }
  if (!input.side) return { kind: "disabled", label: labels.chooseSide, condition: null };
  if (input.amount <= 0) return { kind: "disabled", label: labels.enterAmount, condition: null };
  if (input.check) {
    const label = input.check.id === "balance-short" ? labels.notEnough : input.check.copy;
    return { kind: "disabled", label, condition: input.check };
  }
  if (input.closed) return { kind: "disabled", label: labels.closed, condition: input.closed };
  return { kind: "review", label: labels.review };
}

/** "+$0.25" → 0.25. */
export const presetValue = (label: string) => Number(label.replace(/[^0-9.]/g, ""));

/** The amount typed, as dollars to the cent; 0 for nothing or nonsense. */
export function parseAmount(text: string): number {
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? Math.floor(n * 100 + 1e-9) / 100 : 0;
}
