/**
 * Amounts as people read them: USDC and dollars to the cent, HBAR to two places (four under 1), never a float in
 * between (base units stay bigint until the last step). Hidden amounts (Settings) show as dots everywhere.
 */
import { HBAR_DECIMALS } from "@kakehiki/core";

export const USDC_DECIMALS = 6;
const ZERO = BigInt(0);
const TEN = BigInt(10);
export const HIDDEN = "••••";

/** A base-unit bigint as a decimal string with at most `places` decimals, trailing zeros trimmed to `min`. */
export function fromUnits(value: bigint, decimals: number, places: number, min = 0): string {
  const negative = value < ZERO;
  const abs = negative ? -value : value;
  const scale = TEN ** BigInt(decimals);
  const whole = abs / scale;
  const fraction = (abs % scale).toString().padStart(decimals, "0").slice(0, places);
  let trimmed = fraction.replace(/0+$/, "");
  if (trimmed.length < min) trimmed = fraction.slice(0, min).padEnd(min, "0");
  const wholeText = whole.toLocaleString("en-US");
  return `${negative ? "-" : ""}${wholeText}${trimmed ? `.${trimmed}` : ""}`;
}

/** Decimal text ("12.5") to base units; null when it isn't a number with at most `decimals` places. */
export function toUnits(text: string, decimals: number): bigint | null {
  const clean = text.trim().replace(/,/g, "");
  if (!/^\d*(\.\d*)?$/.test(clean) || clean === "" || clean === ".") return null;
  const [whole = "0", fraction = ""] = clean.split(".");
  if (fraction.length > decimals) return null;
  return BigInt(whole || "0") * TEN ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0");
}

export function formatUsdc(units: bigint): string {
  return fromUnits(units, USDC_DECIMALS, 2, 2);
}

export function formatHbar(tinybars: bigint): string {
  const places = tinybars !== ZERO && tinybars < TEN ** BigInt(HBAR_DECIMALS) ? 4 : 2;
  return fromUnits(tinybars, HBAR_DECIMALS, places);
}

// Cut to the cent like every token amount (3.589 USDC reads 3.58 and $3.58): a total never shows more than is held.
const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", roundingMode: "trunc" });
export function formatUsd(dollars: number): string {
  return USD.format(dollars);
}

// Amounts that must add up across a screen (a guard's spent and left, a repay in History and in its record) round
// half-up to the cent, as the decision records write them.
const USD_ROUNDED = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  roundingMode: "halfExpand",
});
export function formatUsdRounded(dollars: number): string {
  return USD_ROUNDED.format(dollars);
}

/** `0.0.1234567` stays whole; an EVM address shortens to `0x12ab…9f3c`. */
export function shortAddress(address: string): string {
  return address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

// Times are formatted through a `Clock` (`@/clock/clock`), never here: the server and the browser must agree on the zone.
