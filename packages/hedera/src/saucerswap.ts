import { entityIdToEvmAddress, NETWORK_CONFIG, type Network, USDC_DECIMALS } from "@kakehiki/core";
import { type Hex, parseAbi, zeroAddress } from "viem";
import { publicClient } from "./evm";

/*
 * SaucerSwap V2 (a Uniswap V3 fork with HBAR-priced fees) for the WHBAR/USDC pool: on mainnet SaucerSwap's own
 * deep pool, on testnet ours at the oracle price (`seed-pool`). The signatures are read from SaucerSwap's
 * v2-core and v2-periphery sources (refs/saucerswaplabs_saucerswaplabs-v2-*), re-typed here.
 */

export const WHBAR_DECIMALS = 8;

export const saucerFactoryAbi = parseAbi([
  "function getPool(address tokenA, address tokenB, uint24 fee) view returns (address)",
  "function poolCreateFee() view returns (uint256)",
  "function mintFee() view returns (uint256)",
  "function feeAmountTickSpacing(uint24 fee) view returns (int24)",
]);

export const saucerPositionManagerAbi = parseAbi([
  "struct MintParams { address token0; address token1; uint24 fee; int24 tickLower; int24 tickUpper; uint256 amount0Desired; uint256 amount1Desired; uint256 amount0Min; uint256 amount1Min; address recipient; uint256 deadline; }",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
  "function createAndInitializePoolIfNecessary(address token0, address token1, uint24 fee, uint160 sqrtPriceX96) payable returns (address pool)",
  "function mint(MintParams params) payable returns (uint256 tokenSN, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "function refundETH() payable",
  "function positions(uint256 tokenSN) view returns (address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
  "function nft() view returns (address)",
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
]);

export const saucerPoolAbi = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)",
  "function liquidity() view returns (uint128)",
  "function increaseObservationCardinalityNext(uint16 observationCardinalityNext)",
  "function observe(uint32[] secondsAgos) view returns (int56[] tickCumulatives, uint160[] secondsPerLiquidityCumulativeX128s)",
]);

export interface WhbarUsdcPoolKey {
  token0: Hex;
  token1: Hex;
  fee: number;
  /** Pools order their tokens by address: WHBAR comes first on testnet, USDC first on mainnet. */
  whbarIsToken0: boolean;
}

export function whbarUsdcPoolKey(network: Network): WhbarUsdcPoolKey {
  const config = NETWORK_CONFIG[network];
  const whbar = entityIdToEvmAddress(config.whbar);
  const usdc = entityIdToEvmAddress(config.usdc);
  const whbarIsToken0 = BigInt(whbar) < BigInt(usdc);
  return {
    token0: whbarIsToken0 ? whbar : usdc,
    token1: whbarIsToken0 ? usdc : whbar,
    fee: config.saucerswap.whbarUsdcFee,
    whbarIsToken0,
  };
}

const Q96 = 2n ** 96n;
/** WHBAR base units per USDC base unit at $1 per HBAR: the two tokens' decimals differ by two places. */
const DECIMAL_SHIFT = 10 ** (WHBAR_DECIMALS - USDC_DECIMALS);

/** The pool's raw price (token1 base units per token0 base unit) for a dollar price of HBAR. */
function rawPrice(usdPerHbar: number, whbarIsToken0: boolean): number {
  return whbarIsToken0 ? usdPerHbar / DECIMAL_SHIFT : DECIMAL_SHIFT / usdPerHbar;
}

/** √price × 2^96 for an oracle price of HBAR (`price` with `decimals` places), exact in integers. */
export function usdPerHbarToSqrtPriceX96(price: bigint, decimals: number, whbarIsToken0: boolean): bigint {
  const usdc = price * 10n ** BigInt(USDC_DECIMALS);
  const whbar = 10n ** BigInt(decimals) * 10n ** BigInt(WHBAR_DECIMALS);
  const [num, den] = whbarIsToken0 ? [usdc, whbar] : [whbar, usdc];
  return isqrt((num * Q96 * Q96) / den);
}

export function sqrtPriceX96ToUsdPerHbar(sqrtPriceX96: bigint, whbarIsToken0: boolean): number {
  const raw = (Number(sqrtPriceX96) / Number(Q96)) ** 2;
  return whbarIsToken0 ? raw * DECIMAL_SHIFT : DECIMAL_SHIFT / raw;
}

/** The (fractional) tick at a dollar price of HBAR; ticks rise with token1's price in token0. */
export function usdPerHbarToTick(usdPerHbar: number, whbarIsToken0: boolean): number {
  return Math.log(rawPrice(usdPerHbar, whbarIsToken0)) / Math.log(1.0001);
}

export function tickToUsdPerHbar(tick: number, whbarIsToken0: boolean): number {
  const raw = 1.0001 ** tick;
  return whbarIsToken0 ? raw * DECIMAL_SHIFT : DECIMAL_SHIFT / raw;
}

export interface WhbarUsdcPool extends WhbarUsdcPoolKey {
  address: Hex;
  sqrtPriceX96: bigint;
  tick: number;
  usdPerHbar: number;
  /** Liquidity in range at the current price; zero means a swap there finds nothing. */
  liquidity: bigint;
  observationCardinalityNext: number;
}

/** The network's WHBAR/USDC pool as it stands, or null when it hasn't been created. */
export async function readWhbarUsdcPool(network: Network): Promise<WhbarUsdcPool | null> {
  const key = whbarUsdcPoolKey(network);
  const client = publicClient(network);
  const address = await client.readContract({
    address: entityIdToEvmAddress(NETWORK_CONFIG[network].saucerswap.v2Factory),
    abi: saucerFactoryAbi,
    functionName: "getPool",
    args: [key.token0, key.token1, key.fee],
  });
  if (address === zeroAddress) return null;
  const pool = { address, abi: saucerPoolAbi } as const;
  const [[sqrtPriceX96, tick, , , observationCardinalityNext], liquidity] = await Promise.all([
    client.readContract({ ...pool, functionName: "slot0" }),
    client.readContract({ ...pool, functionName: "liquidity" }),
  ]);
  return {
    ...key,
    address,
    sqrtPriceX96,
    tick,
    usdPerHbar: sqrtPriceX96 === 0n ? 0 : sqrtPriceX96ToUsdPerHbar(sqrtPriceX96, key.whbarIsToken0),
    liquidity,
    observationCardinalityNext,
  };
}

function isqrt(value: bigint): bigint {
  if (value < 2n) return value;
  let x = BigInt(Math.floor(Math.sqrt(Number(value))));
  // Newton's method from the float guess, then settle on the floor.
  for (;;) {
    const next = (x + value / x) >> 1n;
    if (next >= x - 1n && next <= x + 1n) {
      x = next;
      break;
    }
    x = next;
  }
  while (x * x > value) x -= 1n;
  while ((x + 1n) * (x + 1n) <= value) x += 1n;
  return x;
}
