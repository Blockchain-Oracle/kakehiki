/**
 * What holdings are worth in dollars, the one way the app adds them up (the live total, the value chart, its change):
 * HBAR at the network's own rate, WHBAR the same (it is HBAR wrapped one for one), USDC at a dollar. Each part is cut
 * to the cent first, as the rows show it, so the parts always add up to the total.
 */
export function holdingsUsd(
  holdings: { hbar: number; usdc: number; whbar: number },
  hbarUsd: number,
): number {
  const sum = cents(holdings.usdc) + cents(holdings.hbar * hbarUsd) + cents(holdings.whbar * hbarUsd);
  // Whole cents added in floating point: round the sum back onto the cent.
  return Math.round(sum * 100) / 100;
}

/** A dollar value cut to the cent, as `formatUsd` shows it. */
export function cents(dollars: number): number {
  return Math.trunc(dollars * 100 + 1e-9) / 100;
}

/** The spans the value chart reads, shortest first. */
export const VALUE_RANGES = ["1D", "1W", "All"] as const;
export type ValueRange = (typeof VALUE_RANGES)[number];

/** The account's value in dollars at one moment. */
export interface ValuePoint {
  ms: number;
  usd: number;
}

/** How the value moved across a range: now against where the range starts (null when there's nothing to compare). */
export function valueChange(
  points: readonly ValuePoint[],
  nowUsd: number | null,
): { usd: number; pct: number | null } | null {
  const first = points[0];
  if (!first || nowUsd === null) return null;
  const usd = Math.round((nowUsd - first.usd) * 100) / 100;
  return { usd, pct: first.usd > 0 ? (usd / first.usd) * 100 : null };
}
