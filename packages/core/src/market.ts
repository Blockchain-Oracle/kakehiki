import type { Network } from "./networks";

/** Round lengths in seconds, on the UTC clock (D2). */
export const CADENCES = { "5m": 300, "15m": 900 } as const;
export type Cadence = keyof typeof CADENCES;

/** Amounts are USDC base units (6 decimals). */
export const USDC_DECIMALS = 6;
export const usd = (dollars: number): bigint => BigInt(Math.round(dollars * 10 ** USDC_DECIMALS));

/** Market rules from research/01 §6 and product-fidelity/flows/trade.md. Basis points: 10_000 = 100%. */
export const MARKET = {
  /** Next-round lane price per $1 share: 52.5 cents, so a win pays 1.90x. */
  nextLanePriceBps: 5_250,
  /** Next-round lane closes this many seconds before the round starts. */
  nextLaneCloseBeforeStartS: 10,
  /** Live lane opens this many seconds after the start and closes this many seconds before the end. */
  liveLaneOpenAfterStartS: 5,
  liveLaneCloseBeforeEndS: 60,
  /** Base spread on the live lane, in basis points of $1 (2.5 cents). */
  liveBaseSpreadBps: 250,
  /** Most the house adds for a lopsided book, per share (5 cents). */
  maxSkewBps: 500,
  /** A live entry is filled at the first oracle second after the request, within this window, or lapses. */
  fillWindowS: 10,
  /** A round with no accepted closing price by this long after its end is refunded. */
  voidAfterEndS: 600,
  /** Accepted window for a settlement proof: timestamp in [T, T + tolerance]. */
  priceToleranceS: 5,
  /** Smallest call. */
  minStake: usd(0.25),
  /** Caps as a share of the house vault's value. */
  capPerTradeBps: 200,
  capPerSideRoundBps: 400,
  capOpenTotalBps: 1_000,
} as const;

/** Circuit breakers (research/01 §6). */
export const BREAKERS = {
  oracleMaxAgeS: 5,
  maxDivergenceFromChainlinkBps: 25,
  maxNavDrop24hBps: 2_000,
  minNavShareOfSeedBps: 7_000,
} as const;

/** Mainnet seed is Abu's $50 (asks.md, 4 Dec 2026). Testnet's is set when the test vault is funded. */
export const HOUSE_SEED: Record<Network, bigint | null> = {
  mainnet: usd(50),
  testnet: null,
};
