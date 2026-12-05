import type { Network } from "./networks";

/** Round lengths in seconds, on the UTC clock (D2). */
export const CADENCES = { "5m": 300, "15m": 900 } as const;
export type Cadence = keyof typeof CADENCES;

/** Amounts are USDC base units (6 decimals). */
export const USDC_DECIMALS = 6;
export const usd = (dollars: number): bigint => BigInt(Math.round(dollars * 10 ** USDC_DECIMALS));

/*
 * Every value below is the same number as a constant in packages/contracts/src, named in its comment.
 * packages/contracts/test/Constants.t.sol checks them against the contracts, through the config file that
 * scripts/contracts-config.ts writes (packages/contracts/config/market.json); CI regenerates it and fails if it changed.
 */

/** The book's fixed rules (RoundBook, D34–D38). A share pays $1, so prices are fractions of $1. */
export const MARKET = {
  /** The next-round lane closes this long before the round starts (NEXT_CLOSE_BEFORE_S). */
  nextLaneCloseBeforeStartS: 10,
  /**
   * The live lane opens once the round's opening price is final, `PRICE_RULES.finalAfterS` after it is first
   * recorded (about T0 + 31 s at the earliest, D36), and closes this long before the end (LIVE_CLOSE_BEFORE_S).
   */
  liveLaneCloseBeforeEndS: 60,
  /** A live request or sell-back fills from an observation in [t + from, t + until) after its consensus second t (D37). */
  fillFromS: 1,
  fillUntilS: 3,
  /** Unfilled this long, a request can be expired by anyone and its stake comes back in full (REQUEST_TTL_S). */
  requestTtlS: 20,
  /** A share never trades below or above these (FLOOR_PRICE, CEILING_PRICE). */
  floorPrice: 0.05,
  ceilingPrice: 0.95,
  /**
   * Added to the fair price to buy and taken off to sell, on both lanes. Each asset's spread starts at the base
   * (BASE_SPREAD) and the House can widen it up to the most (MAX_SPREAD) as its own balance falls (A9); the live value
   * is `RoundBook.houseSpread(asset)`.
   */
  baseSpread: 0.025,
  maxSpread: 0.1,
  /**
   * What the house adds for a lopsided book, per share, at a side's full exposure cap: each asset's ceiling starts at
   * the base (BASE_SKEW) and the House can steepen it up to the most (MAX_SKEW) as its balance falls (A9); the live
   * value is `RoundBook.houseSkew(asset)`.
   */
  baseSkew: 0.05,
  maxSkew: 0.1,
  /** The oracle lag the live lane's spread prices in (LAG_S). */
  lagS: 2,
  /**
   * How far a live fill may land from the price the review held, per share (D53): an entry's limit is the held price
   * plus this, a sell-back's minimum the held price minus this. Past it the fill refuses: the stake comes back, or the
   * position stays. The contracts take any limit; this is what the app and its agents send.
   */
  heldPriceSlack: 0.02,
  /** Bounds on the House's settings: σ per asset, the next lane's tie tilt, the tie half step against the strike. */
  minSigmaBps: 3_000,
  maxSigmaBps: 30_000,
  maxTilt: 0.03,
  maxHalfStepBps: 5,
  /** A round joins the void queue of the hour its end + this falls in (VOID_AFTER_S, D40). */
  voidAfterS: 600,
} as const;

/** How a boundary's price is fixed (PriceGate, D36 and D43). */
export const PRICE_RULES = {
  /** Boundaries every five minutes; fifteen-minute rounds use every third one (GRID_S). */
  gridS: 300,
  /** Boundary T's price is the earliest observation in [T, T + 5 s] (WINDOW_MS). */
  windowMs: 5_000,
  /** Prices for T can be submitted until T + 9 min 30 s (SUBMIT_UNTIL_S). */
  submitUntilS: 570,
  /** A price is final this long after it is first recorded (FINAL_AFTER_S). */
  finalAfterS: 30,
  /** A price never recorded is lost at T + 10 min, and rounds that need it void (LOST_AFTER_S). */
  lostAfterS: 600,
  /** A price this far from Chainlink is refused, while Chainlink is under a day old (SETTLEMENT_BAND_*). */
  settlementBandBps: 1_500,
  settlementBandMaxAgeS: 86_400,
  /**
   * A fill is refused when the oracle is this far from a Chainlink under 10 minutes old (QUOTE_BAND_*): wide, because
   * Chainlink updates only on a 0.5% move and trails Supra in fast markets (D49, spike.md #19).
   */
  quoteBandBps: 500,
  quoteBandMaxAgeS: 600,
} as const;

/**
 * The caps the deploy script gives the vault, as shares of its NAV (research/01 §6.4, D16, D33). The app reads the
 * live values from `HouseVault.limits()`, since the owner can change them inside `VAULT_BOUNDS`.
 */
export const VAULT_CAPS = {
  perTradeBps: 200,
  perPositionBps: 400,
  perSideBps: 400,
  openRiskBps: 1_000,
  /** At least $0.30 on the spike's `enter`; R1 sets it from the deployed `enter`'s gas (S01 acceptance #15). */
  minStake: usd(0.3),
  /** The House agent's settlement fee: a share of a round's realised surplus, capped per round (D27, D41). */
  feeBps: 1_000,
  feePerRoundCap: usd(0.2),
} as const;

/** What the owner can never set the caps past (HouseVault's MAX_ and MIN_ constants). */
export const VAULT_BOUNDS = {
  maxPerTradeBps: 500,
  maxPerPositionBps: 1_000,
  maxPerSideBps: 1_000,
  maxOpenRiskBps: 2_500,
  minMinStake: usd(0.1),
  maxMinStake: usd(5),
  maxFeeBps: 2_000,
  maxFeePerRound: usd(0.5),
} as const;

/** Breakers (research/01 §6.4). Each stops new risk only; exits, payouts and refunds go on. */
export const BREAKERS = {
  /** The worker stops quoting when its newest oracle second is older than this. */
  oracleMaxAgeS: 5,
  /** The vault takes no new risk once NAV is this far below the day's anchor (DRAWDOWN_24H_BPS)… */
  drawdown24hBps: 2_000,
  /** …or below this share of the principal deposited (FLOOR_OF_PRINCIPAL_BPS). */
  floorOfPrincipalBps: 7_000,
} as const;

/** How long the vault keeps its drawdown anchor before rolling it to the NAV (HouseVault `DAY`). */
export const ANCHOR_LIFE_S = 86_400;

/**
 * The drawdown anchor the vault will use at its next new-risk call: the stored one while it is younger than a day,
 * otherwise the NAV itself, since that call rolls it first. While the House holds new risk nothing rolls the stored
 * anchor, so judging against it would keep a market stopped after the loss has left the 24-hour window.
 */
export function liveAnchorNav(nav: bigint, anchorNav: bigint, anchorAtS: bigint, nowS: number): bigint {
  return BigInt(nowS) >= anchorAtS + BigInt(ANCHOR_LIFE_S) ? nav : anchorNav;
}

/** Mainnet seed is Abu's $50 (asks.md, 4 Dec 2026). Testnet's is set when the test vault is funded. */
export const HOUSE_SEED: Record<Network, bigint | null> = {
  mainnet: usd(50),
  testnet: null,
};
