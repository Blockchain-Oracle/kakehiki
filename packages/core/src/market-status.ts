import type { Asset } from "./assets";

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
  readAtMs: number;
}

export interface MarketStatusData {
  assets: Record<Asset, AssetStatus>;
  vault: VaultStatus | null;
  contracts: unknown;
}
