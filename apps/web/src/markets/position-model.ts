/**
 * Where one of your calls stands, as the page says it (flows/trade.md): before its round, live (with what selling it
 * back gets now), being sold, waiting for its result, won and paid or to collect, lost, a payment waiting, voided with
 * the stake to get back, refunded or sold. Pure: the series chips, Portfolio, the result toasts and the Needs-you strip
 * all read it, so they never disagree.
 */
import { MARKET, quote } from "@kakehiki/core";
import type { MyPosition } from "./use-my-calls";

const HOUR_MS = 3_600_000;
/**
 * Decision 5: the House pays a settled round's winners by cursor first, so for this long after settlement a win reads
 * "Paying" and Collect isn't offered yet.
 */
export const HOUSE_PAYS_FIRST_MS = 60_000;

/** HTS codes a failed payment can carry (D31, D41): the token isn't associated, or it's frozen on the account. */
export const PAY_CODE = { success: 22, unassociated: 184, frozen: 165 } as const;

export type PositionState =
  | { kind: "next" }
  | { kind: "live" }
  /** A sell-back request of its own is waiting for the house's fill. */
  | { kind: "selling"; requestId: number; createdS: number }
  /** The round has ended; its closing price is being recorded and made final, then it settles (≈ 40–55 s). */
  | { kind: "waiting" }
  /** Ended past its void deadline with nothing recorded: collecting finishes it (settles or voids) and pays. */
  | { kind: "stuck" }
  /** `paying`: settled under a minute ago and not paid yet; the House is paying it (Decision 5). */
  | { kind: "won"; amount: bigint; paid: boolean; paying: boolean }
  | { kind: "lost" }
  | { kind: "claimable"; amount: bigint; code: number | null }
  | { kind: "voided"; amount: bigint }
  | { kind: "refunded"; amount: bigint }
  | { kind: "sold"; proceeds: bigint };

export function positionState(p: MyPosition, nowMs: number): PositionState {
  const payout = BigInt(p.payout);
  const stake = BigInt(p.stake);
  const paid = p.paidAmount !== null ? BigInt(p.paidAmount) : null;
  switch (p.status) {
    case "sold":
      return { kind: "sold", proceeds: p.sell?.proceeds ? BigInt(p.sell.proceeds) : (paid ?? BigInt(0)) };
    case "refunded":
      return { kind: "refunded", amount: paid ?? stake };
    case "paid":
      return { kind: "won", amount: paid ?? payout, paid: true, paying: false };
    case "claimable":
      return { kind: "claimable", amount: paid ?? payout, code: p.payCode };
    case "lost":
      return { kind: "lost" };
    case "open":
      break;
  }
  if (p.round.status === "settled") {
    const won = p.round.upWon === (p.side === "up");
    const finishedAt = p.round.finishedAtMs;
    const paying = finishedAt !== null && nowMs < finishedAt + HOUSE_PAYS_FIRST_MS;
    return won ? { kind: "won", amount: payout, paid: false, paying } : { kind: "lost" };
  }
  if (p.round.status === "voided") return { kind: "voided", amount: stake };
  if (nowMs < p.startMs) return { kind: "next" };
  if (nowMs < p.endMs) {
    const sell = p.sell;
    if (sell?.status === "pending" && nowMs < (sell.createdS + MARKET.requestTtlS) * 1000) {
      return { kind: "selling", requestId: sell.id, createdS: sell.createdS };
    }
    return { kind: "live" };
  }
  return nowMs >= p.endMs + MARKET.voidAfterS * 1000 ? { kind: "stuck" } : { kind: "waiting" };
}

/** Something on it is yours to do: collect a win, get a voided stake back, take a waiting payment, or finish it. */
export function needsYou(state: PositionState): boolean {
  return (
    (state.kind === "won" && !state.paid && !state.paying) ||
    state.kind === "voided" ||
    state.kind === "claimable" ||
    state.kind === "stuck"
  );
}

/** Its round has a result, or will never have one: no longer worth a live chip. */
export function finished(state: PositionState): boolean {
  return !["next", "live", "selling", "waiting"].includes(state.kind);
}

/**
 * What selling a live position back gets now: the House's bid per share (fair for its side minus the lag-widened
 * spread, capped at the ceiling, as `fillSellBack` prices it), shown in whole cents rounded down so it's never shown
 * higher than it is, and the least the sale accepts, 2¢ under that (D53). Null under a cent: a sale returns nothing.
 */
export function sellTerms(
  payout: bigint,
  fairForSide: number,
  spread: number,
): { bid: number; proceeds: bigint; minProceeds: bigint } | null {
  const cents = Math.floor(quote.bid(fairForSide, spread, MARKET.ceilingPrice) * 100 + 1e-9);
  if (cents < 1) return null;
  const minCents = Math.max(cents - Math.round(MARKET.heldPriceSlack * 100), 0);
  return {
    bid: cents / 100,
    proceeds: (payout * BigInt(cents)) / BigInt(100),
    minProceeds: (payout * BigInt(minCents)) / BigInt(100),
  };
}

/**
 * When the hourly sweep refunds a voided round on its own (D40): RoundBook files the round under the hour of its void
 * deadline, and the House's schedule for that hour runs once the hour is over.
 */
export function sweepAtMs(endMs: number): number {
  return (Math.floor((endMs + MARKET.voidAfterS * 1000) / HOUR_MS) + 1) * HOUR_MS;
}
