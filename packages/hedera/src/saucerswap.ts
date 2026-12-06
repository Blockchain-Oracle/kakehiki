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
  "struct DecreaseLiquidityParams { uint256 tokenSN; uint128 liquidity; uint256 amount0Min; uint256 amount1Min; uint256 deadline; }",
  "struct CollectParams { uint256 tokenSN; address recipient; uint128 amount0Max; uint128 amount1Max; }",
  "function decreaseLiquidity(DecreaseLiquidityParams params) payable returns (uint256 amount0, uint256 amount1)",
  "function collect(CollectParams params) payable returns (uint256 amount0, uint256 amount1)",
  "function burn(uint256 tokenSN) payable",
  "function unwrapWHBAR(uint256 amountMinimum, address recipient) payable",
  "function sweepToken(address token, uint256 amountMinimum, address recipient) payable",
  "function positions(uint256 tokenSN) view returns (address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
  "function nft() view returns (address)",
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
]);

/** The V2 SwapRouter (Uniswap V3 periphery's): selectors checked in the deployed bytecode on testnet, 5 Dec. */
export const saucerRouterAbi = parseAbi([
  "struct ExactInputSingleParams { address tokenIn; address tokenOut; uint24 fee; address recipient; uint256 deadline; uint256 amountIn; uint256 amountOutMinimum; uint160 sqrtPriceLimitX96; }",
  "function exactInputSingle(ExactInputSingleParams params) payable returns (uint256 amountOut)",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
  "function unwrapWHBAR(uint256 amountMinimum, address recipient) payable",
  "function refundETH() payable",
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

/** A pool fee tier in hundredths of a basis point (1500 = 0.15%), as Uniswap V3 counts it. */
const FEE_DENOMINATOR = 1_000_000n;

export interface PriceMove {
  /** Which token goes in to move the price there: the pool's raw price rises when token1 goes in. */
  tokenIn: "token0" | "token1";
  /** What goes in, the pool's fee included, rounded up. */
  amountIn: bigint;
  /** What comes out, rounded down. */
  amountOut: bigint;
}

/**
 * The trade that moves a pool from `from` to `to` (both √price × 2^96) through `liquidity`, assuming that liquidity
 * holds across the move (one position, no tick with other liquidity in between): Uniswap V3's swap-step formulas.
 * The swap itself carries `to` as its price limit, so it stops there whatever this estimate is off by.
 */
export function tradeToPrice(liquidity: bigint, from: bigint, to: bigint, fee: number): PriceMove {
  if (liquidity === 0n || from === to) return { tokenIn: "token1", amountIn: 0n, amountOut: 0n };
  const withFee = (net: bigint) => {
    const keep = FEE_DENOMINATOR - BigInt(fee);
    return (net * FEE_DENOMINATOR + keep - 1n) / keep;
  };
  const [lo, hi] = from < to ? [from, to] : [to, from];
  const amount0 = (liquidity * Q96 * (hi - lo)) / (hi * lo);
  const amount1 = (liquidity * (hi - lo)) / Q96;
  return to > from
    ? { tokenIn: "token1", amountIn: withFee(amount1 + 1n), amountOut: amount0 }
    : { tokenIn: "token0", amountIn: withFee(amount0 + 1n), amountOut: amount1 };
}

/** √(1.0001^tick) × 2^96, for the range edges of a position. */
export function tickToSqrtPriceX96(tick: number): bigint {
  return BigInt(Math.round(Math.sqrt(1.0001 ** tick) * Number(Q96)));
}

/**
 * Where a trade back to the oracle starts meeting liquidity, and how much. A pool with liquidity at its price trades
 * from there. A pool without any (its price has left every range: with one position, ours) moves free across the
 * empty stretch to the range's nearest edge, then trades through the range's liquidity: sized from that edge, or the
 * House would see a zero-sized trade and never bring the pool back. `null` when there is no range to trade through.
 */
export function tradeStart(
  pool: { liquidity: bigint; sqrtPriceX96: bigint },
  range: { tickLower: number; tickUpper: number; liquidity: bigint } | null,
): { liquidity: bigint; sqrtPriceX96: bigint } | null {
  if (pool.liquidity > 0n) return { liquidity: pool.liquidity, sqrtPriceX96: pool.sqrtPriceX96 };
  if (!range || range.liquidity === 0n) return null;
  const lower = tickToSqrtPriceX96(range.tickLower);
  const upper = tickToSqrtPriceX96(range.tickUpper);
  // The nearer edge; also right at an edge, where the float edge and the pool's exact one can differ by a hair.
  const edge = pool.sqrtPriceX96 - lower < upper - pool.sqrtPriceX96 ? lower : upper;
  return { liquidity: range.liquidity, sqrtPriceX96: edge };
}

/**
 * A position mint's gas limit. The relay can't estimate a mint (its EVM gives the new NFT another serial), and a
 * first mint to an account also pays the NFT's automatic association as gas: 719,300 of 1,477,079 (spike.md #18).
 */
export const SAUCER_MINT_GAS = 2_200_000n;

/** A range `rangeBps` either side of a dollar price of HBAR, rounded outward to the pool's tick spacing. */
export function rangeTicks(
  usdPerHbar: number,
  rangeBps: number,
  spacing: number,
  whbarIsToken0: boolean,
): { tickLower: number; tickUpper: number } {
  const centre = usdPerHbarToTick(usdPerHbar, whbarIsToken0);
  const halfWidth = Math.log(1 + rangeBps / 10_000) / Math.log(1.0001);
  return {
    tickLower: Math.floor((centre - halfWidth) / spacing) * spacing,
    tickUpper: Math.ceil((centre + halfWidth) / spacing) * spacing,
  };
}

/** The dollar prices of HBAR at a range's edges, low first (tick order flips with the token order). */
export function rangeUsd(tickLower: number, tickUpper: number, whbarIsToken0: boolean): [number, number] {
  const a = tickToUsdPerHbar(tickLower, whbarIsToken0);
  const b = tickToUsdPerHbar(tickUpper, whbarIsToken0);
  return a < b ? [a, b] : [b, a];
}

/** Uniswap V3's LiquidityAmounts, in floating point: what `liquidity` in [tickLower, tickUpper] holds at `sqrtPriceX96`. */
export function amountsForLiquidity(
  sqrtPriceX96: bigint,
  tickLower: number,
  tickUpper: number,
  liquidity: bigint,
): { amount0: bigint; amount1: bigint } {
  const [s, a, b] = sqrtRange(sqrtPriceX96, tickLower, tickUpper);
  const l = Number(liquidity);
  const amount0 = s < b ? l * (1 / Math.max(s, a) - 1 / b) : 0;
  const amount1 = s > a ? l * (Math.min(s, b) - a) : 0;
  return { amount0: BigInt(Math.floor(amount0)), amount1: BigInt(Math.floor(amount1)) };
}

/** The most liquidity `amount0` and `amount1` can add in [tickLower, tickUpper] at `sqrtPriceX96`. */
export function liquidityForAmounts(
  sqrtPriceX96: bigint,
  tickLower: number,
  tickUpper: number,
  amount0: bigint,
  amount1: bigint,
): bigint {
  const [s, a, b] = sqrtRange(sqrtPriceX96, tickLower, tickUpper);
  const from0 = (lo: number, hi: number) => Number(amount0) / (1 / lo - 1 / hi);
  const from1 = (lo: number, hi: number) => Number(amount1) / (hi - lo);
  const l = s <= a ? from0(a, b) : s >= b ? from1(a, b) : Math.min(from0(s, b), from1(a, s));
  return BigInt(Math.floor(l));
}

function sqrtRange(sqrtPriceX96: bigint, tickLower: number, tickUpper: number): [number, number, number] {
  return [Number(sqrtPriceX96) / Number(Q96), 1.0001 ** (tickLower / 2), 1.0001 ** (tickUpper / 2)];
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
