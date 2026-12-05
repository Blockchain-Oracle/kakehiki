import type { Asset } from "./assets";
import type { Cadence } from "./market";

/**
 * The `market_status` row the worker writes every 5 s per network, as the web app reads it: the oracle and Chainlink
 * per asset with the House's levers, the vault's money and limits, and every breaker. Amounts are decimal strings of
 * base units (USDC 6 decimals; spread, skew and tilt WAD), so nothing loses precision on the way.
 */
export interface AssetStatus {
  supra: { price: string; decimals: number; observedMs: number; ageMs: number | null } | null;
  chainlink: { answer: string; decimals: number; updatedAt: number; ageS: number | null } | null;
  deviationBps: number | null;
  sigmaBps: number | null;
  spread: string | null;
  skew: string | null;
  /** The next lane's tie tilt by cadence in seconds ("300", "900"). */
  tilt: Record<string, string | null>;
  paused: boolean;
  breakers: { oracleStale: boolean; chainlinkDiverged: boolean };
}

export interface VaultStatus {
  cash: string;
  reserved: string;
  owed: string;
  escrowed: string;
  atStake: string;
  openRisk: string;
  nav: string;
  free: string;
  principal: string;
  limits: {
    perTrade: string;
    perPosition: string;
    perSide: string;
    openRiskCap: string;
    minStake: string;
  };
  paused: boolean;
  houseHold: boolean;
  breakers: { drawdown24h: boolean; underPrincipalFloor: boolean; unseeded: boolean };
  /** When the day's NAV anchor was set (ms); it rolls, and the 24-hour breaker lifts, a day later. Older rows lack it. */
  anchorAtMs?: number;
  readAtMs: number;
}

/**
 * A running or upcoming round's book as `RoundBook.rounds(idx)` holds it (USDC base units): what its skew and the
 * room left on each side are worked out from. Only rounds someone has touched have one.
 */
export interface RoundBookStatus {
  idx: number;
  payUp: string;
  payDown: string;
  pendUp: string;
  pendDown: string;
  stakesIn: string;
  paidOut: string;
  openStake: string;
  count: number;
}

/** The key of a round in `books`: its series and start (ms), as `btc-5m-1764950400000`. */
export const bookKey = (asset: Asset, cadence: Cadence, startMs: number): string =>
  `${asset}-${cadence}-${startMs}`;

export interface MarketStatusData {
  assets: Record<Asset, AssetStatus>;
  vault: VaultStatus | null;
  /** The live and next rounds' books, read from the chain with the vault. */
  books: Record<string, RoundBookStatus>;
  contracts: unknown;
}
