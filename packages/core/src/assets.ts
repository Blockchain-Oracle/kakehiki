export const ASSETS = ["BTC", "ETH", "HBAR"] as const;
export type Asset = (typeof ASSETS)[number];

/**
 * Supra DORA pair indexes. Standard USD pairs (6+ sources) are used so prices are in dollars and
 * line up with Chainlink's USD feeds; Premium USDT pairs (8+ sources) are the alternative
 * (research/02 §2b, docs.supra.com data-feeds-index, read 4 Dec 2026).
 */
export const SUPRA_PAIRS: Record<Asset, number> = { BTC: 18, ETH: 19, HBAR: 432 };
export const SUPRA_PAIRS_PREMIUM_USDT: Record<Asset, number> = { BTC: 0, ETH: 1, HBAR: 75 };

/** Coinbase product ids for 1-minute history candles (research/02 §5). */
export const COINBASE_PRODUCTS: Record<Asset, string> = {
  BTC: "BTC-USD",
  ETH: "ETH-USD",
  HBAR: "HBAR-USD",
};
