export const ASSETS = ["BTC", "ETH", "HBAR"] as const;
export type Asset = (typeof ASSETS)[number];

/**
 * Supra DORA pair indexes. Standard USD pairs (6+ sources) are used so prices are in dollars and
 * line up with Chainlink's USD feeds; Premium USDT pairs (8+ sources) are the alternative
 * (research/02 §2b, docs.supra.com data-feeds-index, read 4 Dec 2026).
 */
export const SUPRA_PAIRS: Record<Asset, number> = { BTC: 18, ETH: 19, HBAR: 432 };
export const SUPRA_PAIRS_PREMIUM_USDT: Record<Asset, number> = { BTC: 0, ETH: 1, HBAR: 75 };

/**
 * Half of each pair's smallest price step in dollars, the tie correction Up is priced with (D38): the strike is
 * lowered by this much, because Up wins when the closing price equals the opening one. Measured from the stored
 * testnet seconds (spike.md #17; re-read 4 Dec 2026 22:13 UTC): BTC $0.0025, ETH ≈ $0.001, HBAR $0.00001 (HBAR
 * is unchanged in two seconds of three, so its ties are the ones that matter).
 */
export const HALF_STEP_USD: Record<Asset, number> = { BTC: 0.00125, ETH: 0.0005, HBAR: 0.000005 };

/** Coinbase product ids for 1-minute history candles (research/02 §5). */
export const COINBASE_PRODUCTS: Record<Asset, string> = {
  BTC: "BTC-USD",
  ETH: "ETH-USD",
  HBAR: "HBAR-USD",
};
