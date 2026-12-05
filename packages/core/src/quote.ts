/**
 * The house's prices for Up and Down, as probabilities per $1 share (0.525 = 52.5 cents; a share pays $1 if its
 * side wins). The same formulas live in packages/contracts/src/libraries/QuoteMath.sol, which decides every
 * real fill; this copy quotes in the app, the API and the agents. `pnpm --filter @kakehiki/core fixtures`
 * writes the grid that packages/contracts/test/QuoteMath.t.sol checks against Solidity.
 * Mechanism: context/10-build/research/01-market-mechanism.md §6.2–6.3. Up wins ties and the oracle moves in
 * steps, so Up is priced against the strike lowered by half a step (PLAN D38).
 */

import { MARKET } from "./market";

export const SECONDS_PER_YEAR = 31_536_000;
const CDF_CUTOFF = 8;
const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);
/** Zelen & Severo (Abramowitz & Stegun 26.2.17), |error| < 7.5e-8. */
const ZS = { p: 0.2316419, b: [0.31938153, -0.356563782, 1.781477937, -1.821255978, 1.330274429] } as const;

/** Standard normal density φ(x). */
export function normPdf(x: number): number {
  const ax = Math.abs(x);
  if (ax >= CDF_CUTOFF) return 0;
  return Math.exp(-(ax * ax) / 2) * INV_SQRT_2PI;
}

/** Standard normal CDF Φ(x), in [0, 1]. */
export function normCdf(x: number): number {
  if (x >= CDF_CUTOFF) return 1;
  if (x <= -CDF_CUTOFF) return 0;
  const ax = Math.abs(x);
  const t = 1 / (1 + ZS.p * ax);
  const [b1, b2, b3, b4, b5] = ZS.b;
  const poly = t * (b1 + t * (b2 + t * (b3 + t * (b4 + t * b5))));
  const upperTail = Math.min(Math.max(normPdf(ax) * poly, 0), 0.5);
  return x >= 0 ? 1 - upperTail : upperTail;
}

/** d = ln(S/(K − h)) / (σ·√τ), τ in years; `halfStep` is half the feed's smallest price step. */
export function distance(
  spot: number,
  strike: number,
  halfStep: number,
  sigma: number,
  tauSeconds: number,
): number {
  return Math.log(spot / (strike - halfStep)) / (sigma * Math.sqrt(tauSeconds / SECONDS_PER_YEAR));
}

/** Fair price of Up in a live round (ties included), and the distance it came from. */
export function fairUp(
  spot: number,
  strike: number,
  halfStep: number,
  sigma: number,
  tauSeconds: number,
): { fair: number; d: number } {
  const d = distance(spot, strike, halfStep, sigma, tauSeconds);
  return { fair: normCdf(d), d };
}

/**
 * What a tie is worth to Up before a round starts: fair Up at the next lane minus one half. The House sets it per
 * series from this (at most 3¢, PLAN D38); BTC and ETH come out near zero, HBAR's $0.00001 step tilts it ≈ 2¢.
 */
export function tieTilt(price: number, halfStep: number, sigma: number, cadenceSeconds: number): number {
  return fairUp(price, price, halfStep, sigma, cadenceSeconds).fair - 0.5;
}

/** h(τ) = base + φ(d)·√(L/τ): the live lane's spread for an oracle lag of `lagSeconds`. */
export function lagSpread(d: number, baseSpread: number, lagSeconds: number, tauSeconds: number): number {
  return baseSpread + normPdf(d) * Math.sqrt(lagSeconds / tauSeconds);
}

/**
 * Skew premium for a side, and the discount it gets when it is the empty side.
 * `exposure` is what the house loses if this side wins (payouts owed to it minus every stake in the round).
 */
export function skew(
  exposure: number,
  otherExposure: number,
  cap: number,
  maxSkew: number,
): { premium: number; discount: number } {
  if (cap <= 0) return { premium: maxSkew, discount: 0 };
  const premium = (Math.min(Math.max(exposure, 0), cap) * maxSkew) / cap;
  if (premium > 0) return { premium, discount: 0 };
  const otherPremium = (Math.min(Math.max(otherExposure, 0), cap) * maxSkew) / cap;
  return { premium: 0, discount: otherPremium / 2 };
}

/** A side's ask, clamped to [floor, ceiling]. */
export function ask(
  fair: number,
  spread: number,
  premium: number,
  discount: number,
  floor: number,
  ceiling: number,
): number {
  const raw = Math.max(fair + spread + premium - discount, 0);
  return Math.min(Math.max(raw, floor), ceiling);
}

/** What the house pays per share to buy a position back: fair minus the spread, never below zero. */
export function bid(fair: number, spread: number, ceiling: number): number {
  return Math.min(Math.max(fair - spread, 0), ceiling);
}

/** "pays 1.90×" for a price of 0.525. */
export function paysMultiple(price: number): number {
  return 1 / price;
}

/** What a round's book holds, in dollars: the inputs to its skew (RoundBook's `Round`). */
export interface Book {
  payUp: number;
  payDown: number;
  pendUp: number;
  pendDown: number;
  stakesIn: number;
  paidOut: number;
}

/** A side's skew premium and discount from the round's book, as `RoundBook._skew` works them out. */
export function bookSkew(
  book: Book,
  up: boolean,
  perSide: number,
  maxSkew: number,
): { premium: number; discount: number } {
  const upExposure = Math.max(book.payUp + book.pendUp + book.paidOut - book.stakesIn, 0);
  const downExposure = Math.max(book.payDown + book.pendDown + book.paidOut - book.stakesIn, 0);
  return up
    ? skew(upExposure, downExposure, perSide, maxSkew)
    : skew(downExposure, upExposure, perSide, maxSkew);
}

/**
 * A side's live-lane price now, as `RoundBook` prices a fill (`_fairAt`, `_liveAsk`): fair Up from the oracle
 * against the round's opening price with the half step capped at `maxHalfStepBps` of it, the House's spread widened
 * for the oracle's lag, and the book's skew. `sigma` is annualised (1.87 for 187%).
 */
export function liveAsk(input: {
  up: boolean;
  spot: number;
  strike: number;
  halfStep: number;
  sigma: number;
  tauSeconds: number;
  spread: number;
  skew: { premium: number; discount: number };
}): { price: number; fairUp: number; spread: number } {
  const h = Math.min(input.halfStep, (input.strike * MARKET.maxHalfStepBps) / 10_000);
  const { fair, d } = fairUp(input.spot, input.strike, h, input.sigma, input.tauSeconds);
  const spread = lagSpread(d, input.spread, MARKET.lagS, input.tauSeconds);
  const side = input.up ? fair : 1 - fair;
  const price = ask(
    side,
    spread,
    input.skew.premium,
    input.skew.discount,
    MARKET.floorPrice,
    MARKET.ceilingPrice,
  );
  return { price, fairUp: fair, spread };
}

/**
 * A side's next-lane price, as `RoundBook._nextAsk`: fair Up is one half plus the series' tie tilt (Up wins ties,
 * D38), then the House's spread and the book's skew.
 */
export function nextAsk(input: {
  up: boolean;
  tilt: number;
  spread: number;
  skew: { premium: number; discount: number };
}): number {
  const fair = 0.5 + input.tilt;
  return ask(
    input.up ? fair : 1 - fair,
    input.spread,
    input.skew.premium,
    input.skew.discount,
    MARKET.floorPrice,
    MARKET.ceilingPrice,
  );
}

/** How much more a side can pay out in this round, as `RoundBook._sideRoom`: the cap plus cash in, less what it owes. */
export function sideRoom(book: Book, up: boolean, perSide: number): number {
  const cost = (up ? book.payUp + book.pendUp : book.payDown + book.pendDown) + book.paidOut;
  return Math.max(perSide + book.stakesIn - cost, 0);
}

/** An empty book: a round nobody has touched yet. */
export const EMPTY_BOOK: Book = { payUp: 0, payDown: 0, pendUp: 0, pendDown: 0, stakesIn: 0, paidOut: 0 };
