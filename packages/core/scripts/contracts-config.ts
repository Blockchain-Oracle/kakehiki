/**
 * Writes packages/contracts/config/market.json from this package, so the contracts' side has one source:
 * the market rules under the contracts' constant names (test/Constants.t.sol checks them against the contracts),
 * and the deploy inputs script/Deploy.s.sol reads: the caps, Supra pairs and tie half steps in asset order, and
 * each network's USDC, Supra pull contract and Chainlink feeds by chain id.
 * Run: pnpm --filter @kakehiki/core fixtures
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ASSETS, HALF_STEP_USD, SUPRA_PAIRS } from "../src/assets";
import { entityIdToEvmAddress } from "../src/ids";
import { BREAKERS, MARKET, PRICE_RULES, VAULT_BOUNDS, VAULT_CAPS } from "../src/market";
import { NETWORK_CONFIG, NETWORKS } from "../src/networks";

const OUT = fileURLToPath(new URL("../../contracts/config/market.json", import.meta.url));

/** A dollar amount or a fraction of $1 as a WAD string (1e18 = 1), through whole nano-units so no float noise reaches the digits. */
const wad = (x: number): string => {
  const nano = BigInt(Math.round(x * 1e9));
  return nano === 0n ? "0" : `${nano}000000000`;
};
const units = (amount: bigint): string => amount.toString();

const config = {
  book: {
    NEXT_CLOSE_BEFORE_S: MARKET.nextLaneCloseBeforeStartS,
    LIVE_CLOSE_BEFORE_S: MARKET.liveLaneCloseBeforeEndS,
    FILL_FROM_S: MARKET.fillFromS,
    FILL_UNTIL_S: MARKET.fillUntilS,
    REQUEST_TTL_S: MARKET.requestTtlS,
    FLOOR_PRICE: wad(MARKET.floorPrice),
    CEILING_PRICE: wad(MARKET.ceilingPrice),
    BASE_SPREAD: wad(MARKET.baseSpread),
    MAX_SPREAD: wad(MARKET.maxSpread),
    BASE_SKEW: wad(MARKET.baseSkew),
    MAX_SKEW: wad(MARKET.maxSkew),
    LAG_S: MARKET.lagS,
    MIN_SIGMA_BPS: MARKET.minSigmaBps,
    MAX_SIGMA_BPS: MARKET.maxSigmaBps,
    MAX_TILT: wad(MARKET.maxTilt),
    MAX_HALF_STEP_BPS: MARKET.maxHalfStepBps,
    VOID_AFTER_S: MARKET.voidAfterS,
  },
  gate: {
    GRID_S: PRICE_RULES.gridS,
    WINDOW_MS: PRICE_RULES.windowMs,
    SUBMIT_UNTIL_S: PRICE_RULES.submitUntilS,
    FINAL_AFTER_S: PRICE_RULES.finalAfterS,
    LOST_AFTER_S: PRICE_RULES.lostAfterS,
    SETTLEMENT_BAND_BPS: PRICE_RULES.settlementBandBps,
    SETTLEMENT_BAND_MAX_AGE_S: PRICE_RULES.settlementBandMaxAgeS,
    QUOTE_BAND_BPS: PRICE_RULES.quoteBandBps,
    QUOTE_BAND_MAX_AGE_S: PRICE_RULES.quoteBandMaxAgeS,
  },
  vault: {
    MAX_PER_TRADE_BPS: VAULT_BOUNDS.maxPerTradeBps,
    MAX_PER_POSITION_BPS: VAULT_BOUNDS.maxPerPositionBps,
    MAX_PER_SIDE_BPS: VAULT_BOUNDS.maxPerSideBps,
    MAX_OPEN_RISK_BPS: VAULT_BOUNDS.maxOpenRiskBps,
    MIN_MIN_STAKE: units(VAULT_BOUNDS.minMinStake),
    MAX_MIN_STAKE: units(VAULT_BOUNDS.maxMinStake),
    MAX_FEE_BPS: VAULT_BOUNDS.maxFeeBps,
    MAX_FEE_PER_ROUND: units(VAULT_BOUNDS.maxFeePerRound),
    DRAWDOWN_24H_BPS: BREAKERS.drawdown24hBps,
    FLOOR_OF_PRINCIPAL_BPS: BREAKERS.floorOfPrincipalBps,
  },
  deploy: {
    /** In the contracts' asset order: BTC 0, ETH 1, HBAR 2. */
    pairs: ASSETS.map((asset) => SUPRA_PAIRS[asset]),
    halfSteps: ASSETS.map((asset) => wad(HALF_STEP_USD[asset])),
    caps: {
      perTradeBps: VAULT_CAPS.perTradeBps,
      perPositionBps: VAULT_CAPS.perPositionBps,
      perSideBps: VAULT_CAPS.perSideBps,
      openRiskBps: VAULT_CAPS.openRiskBps,
      minStake: units(VAULT_CAPS.minStake),
      feeBps: VAULT_CAPS.feeBps,
      feePerRoundCap: units(VAULT_CAPS.feePerRoundCap),
    },
  },
  networks: Object.fromEntries(
    NETWORKS.map((network) => {
      const net = NETWORK_CONFIG[network];
      return [
        String(net.chainId),
        {
          name: network,
          usdc: entityIdToEvmAddress(net.usdc),
          supraPull: net.supra.pullContract,
          chainlink: ASSETS.map((asset) => net.chainlink[asset]),
        },
      ];
    }),
  ),
};

writeFileSync(OUT, `${JSON.stringify(config, null, 1)}\n`);
console.log(`contracts config → ${OUT}`);
