import { entityIdToEvmAddress, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import {
  amountsForLiquidity,
  liquidityForAmounts,
  PRIORITY,
  publicClient,
  rangeTicks,
  readWhbarUsdcPool,
  SAUCER_MINT_GAS,
  type Sender,
  type SendResult,
  saucerFactoryAbi,
  saucerPositionManagerAbi,
  saucerRouterAbi,
  tinybarsToWeibars,
  tinycentsToTinybars,
  tradeToPrice,
  type WhbarUsdcPool,
  whbarUsdcPoolKey,
} from "@kakehiki/hedera";
import { encodeFunctionData, erc20Abi, type Hex, maxUint128, parseAbi } from "viem";

const DEADLINE_S = 120;
/** Liquidity taken out or put in must come within this of what the pool's price says it should be. */
const LIQUIDITY_SLIPPAGE_PERCENT = 3n;
/** Extra HBAR sent with a mint above the computed amount; the position manager refunds what isn't used. */
const MINT_HEADROOM_PERCENT = 2n;

const deadline = () => BigInt(Math.floor(Date.now() / 1000) + DEADLINE_S);
const less = (amount: bigint, percent: bigint) => (amount * (100n - percent)) / 100n;

function contracts(network: Network) {
  const config = NETWORK_CONFIG[network];
  return {
    usdc: { address: entityIdToEvmAddress(config.usdc), abi: erc20Abi } as const,
    router: { address: entityIdToEvmAddress(config.saucerswap.v2SwapRouter), abi: saucerRouterAbi } as const,
    manager: {
      address: entityIdToEvmAddress(config.saucerswap.v2PositionManager),
      abi: saucerPositionManagerAbi,
    } as const,
    factory: { address: entityIdToEvmAddress(config.saucerswap.v2Factory), abi: saucerFactoryAbi } as const,
  };
}

/** The House's HBAR (tinybars) and USDC (base units). */
export async function balancesOf(
  network: Network,
  account: Hex,
): Promise<{ tinybars: bigint; usdc: bigint }> {
  const client = publicClient(network);
  const { usdc } = contracts(network);
  const [weibars, usdcBalance] = await Promise.all([
    client.getBalance({ address: account }),
    client.readContract({ ...usdc, functionName: "balanceOf", args: [account] }),
  ]);
  return { tinybars: weibars / 10n ** 10n, usdc: usdcBalance };
}

/**
 * What the House approves SaucerSwap's router and position manager to take, once: 1,000 USDC. An approve costs 726,816
 * gas, nearly what the swap it precedes does (≈ 900,000), so approving each trade's exact amount doubled every
 * trade's gas (House topic 0.0.11736078, 5 Dec 02:10–03:46 UTC). The House holds far less than this.
 */
const STANDING_ALLOWANCE = 1_000_000_000n;

/** Approves `spender` for at least `amount` of USDC from the signer, if it isn't already, as a standing allowance. */
async function ensureAllowance(signer: Sender, spender: Hex, amount: bigint): Promise<SendResult | null> {
  const { usdc } = contracts(signer.network);
  const allowance = await publicClient(signer.network).readContract({
    ...usdc,
    functionName: "allowance",
    args: [signer.address, spender],
  });
  if (allowance >= amount) return null;
  const approve = amount > STANDING_ALLOWANCE ? amount : STANDING_ALLOWANCE;
  return signer.send({ ...usdc, functionName: "approve", args: [spender, approve] }, PRIORITY.admin);
}

/** Swaps USDC for HBAR through the WHBAR/USDC pool (the House's float); HBAR lands in the signer's account. */
/** The router multicall that swaps USDC for WHBAR and unwraps it to `to` as HBAR, refusing less than `minTinybarsOut`. */
function usdcForHbarCall(network: Network, to: Hex, usdcIn: bigint, minTinybarsOut: bigint) {
  const { router } = contracts(network);
  const key = whbarUsdcPoolKey(network);
  const whbar = key.whbarIsToken0 ? key.token0 : key.token1;
  const usdcAddress = key.whbarIsToken0 ? key.token1 : key.token0;
  return {
    ...router,
    functionName: "multicall",
    args: [
      [
        encodeFunctionData({
          abi: router.abi,
          functionName: "exactInputSingle",
          args: [
            {
              tokenIn: usdcAddress,
              tokenOut: whbar,
              fee: key.fee,
              // The router keeps the WHBAR and unwraps it to the House as HBAR in the next call.
              recipient: router.address,
              deadline: deadline(),
              amountIn: usdcIn,
              amountOutMinimum: minTinybarsOut,
              sqrtPriceLimitX96: 0n,
            },
          ],
        }),
        encodeFunctionData({
          abi: router.abi,
          functionName: "unwrapWHBAR",
          args: [minTinybarsOut, to],
        }),
      ],
    ],
  } as const;
}

export async function swapUsdcForHbar(
  signer: Sender,
  usdcIn: bigint,
  minTinybarsOut: bigint,
): Promise<SendResult> {
  const { router } = contracts(signer.network);
  const approved = await ensureAllowance(signer, router.address, usdcIn);
  if (approved && (approved.kind === "refused" || !approved.success)) return approved;
  return signer.send(usdcForHbarCall(signer.network, signer.address, usdcIn, minTinybarsOut), PRIORITY.admin);
}

/**
 * Whether the pool would pay at least `minTinybarsOut` for `usdcIn` now, from the mirror node's EVM: free, nothing
 * sent and nothing written. On 6 Dec our testnet pool held 14 WHBAR, so every refill of 44 HBAR reverted with "Too
 * little received", and each refused try still wrote two records to the House's topic (≈ 1 HBAR an hour).
 */
export async function dryRunUsdcForHbar(
  network: Network,
  from: Hex,
  usdcIn: bigint,
  minTinybarsOut: bigint,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { usdc, router } = contracts(network);
  const allowance = await publicClient(network).readContract({
    ...usdc,
    functionName: "allowance",
    args: [from, router.address],
  });
  // Without the router's allowance the simulation fails on the transfer, not on the pool: let the swap approve
  // first (once, as a standing allowance); its own minimum still refuses a pool that can't pay.
  if (allowance < usdcIn) return { ok: true };
  const call = usdcForHbarCall(network, from, usdcIn, minTinybarsOut);
  try {
    await publicClient(network).estimateContractGas({ ...call, account: from });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error: /Too little received/.test(message) ? "Too little received" : (message.split("\n")[0] ?? ""),
    };
  }
}

export interface PoolTrade {
  tokenIn: "HBAR" | "USDC";
  amountIn: bigint;
  /** What the pool should pay out by the estimate (tinybars or USDC base units). */
  estimatedOut: bigint;
  result: SendResult;
}

/**
 * What trading our pool to `targetSqrtPriceX96` takes within the budget: which token goes in (HBAR or USDC), how much
 * (tinybars or USDC base units) and about what comes out. The House weighs its size against the gas before trading.
 */
export function poolTradeSize(
  pool: WhbarUsdcPool,
  targetSqrtPriceX96: bigint,
  budget: { maxHbarIn: bigint; maxUsdcIn: bigint },
): { whbarIn: boolean; amountIn: bigint; estimatedOut: bigint } {
  const move = tradeToPrice(pool.liquidity, pool.sqrtPriceX96, targetSqrtPriceX96, pool.fee);
  const whbarIn = (move.tokenIn === "token0") === pool.whbarIsToken0;
  const cap = whbarIn ? budget.maxHbarIn : budget.maxUsdcIn;
  // biome-ignore lint/complexity/useMathMinMax: Math.min throws on bigints
  const amountIn = cap <= 0n ? 0n : move.amountIn < cap ? move.amountIn : cap;
  const estimatedOut = (move.amountOut * amountIn) / (move.amountIn === 0n ? 1n : move.amountIn);
  return { whbarIn, amountIn, estimatedOut };
}

/**
 * Trades our pool toward `targetSqrtPriceX96`, spending at most `maxHbarIn` tinybars or `maxUsdcIn` USDC. The swap
 * carries the target as its price limit, so it stops exactly there (or short of it when the budget runs out), and
 * every unit trades at a price between the pool's and the oracle's: no minimum out is needed to protect it.
 */
export async function tradePoolTo(
  signer: Sender,
  pool: WhbarUsdcPool,
  targetSqrtPriceX96: bigint,
  budget: { maxHbarIn: bigint; maxUsdcIn: bigint },
): Promise<PoolTrade | { blocked: string }> {
  const { router } = contracts(signer.network);
  const { whbarIn, amountIn, estimatedOut } = poolTradeSize(pool, targetSqrtPriceX96, budget);
  const whbar = pool.whbarIsToken0 ? pool.token0 : pool.token1;
  const usdcAddress = pool.whbarIsToken0 ? pool.token1 : pool.token0;
  if (amountIn <= 0n) return { blocked: whbarIn ? "no HBAR to spare above the float" : "no USDC" };
  const swap = (recipient: Hex) =>
    encodeFunctionData({
      abi: router.abi,
      functionName: "exactInputSingle",
      args: [
        {
          tokenIn: whbarIn ? whbar : usdcAddress,
          tokenOut: whbarIn ? usdcAddress : whbar,
          fee: pool.fee,
          recipient,
          deadline: deadline(),
          amountIn,
          amountOutMinimum: 0n,
          sqrtPriceLimitX96: targetSqrtPriceX96,
        },
      ],
    });
  if (whbarIn) {
    const result = await signer.send(
      {
        ...router,
        functionName: "multicall",
        args: [[swap(signer.address), encodeFunctionData({ abi: router.abi, functionName: "refundETH" })]],
        value: tinybarsToWeibars(amountIn),
      },
      PRIORITY.admin,
    );
    return { tokenIn: "HBAR", amountIn, estimatedOut, result };
  }
  const approved = await ensureAllowance(signer, router.address, amountIn);
  if (approved && (approved.kind === "refused" || !approved.success)) {
    return { tokenIn: "USDC", amountIn, estimatedOut, result: approved };
  }
  const result = await signer.send(
    {
      ...router,
      functionName: "multicall",
      args: [
        [
          swap(router.address),
          encodeFunctionData({ abi: router.abi, functionName: "unwrapWHBAR", args: [0n, signer.address] }),
        ],
      ],
    },
    PRIORITY.admin,
  );
  return { tokenIn: "USDC", amountIn, estimatedOut, result };
}

export interface HousePosition {
  serial: bigint;
  tickLower: number;
  tickUpper: number;
  liquidity: bigint;
}

/** The position's range and liquidity from the position manager. */
export async function readPosition(network: Network, serial: bigint): Promise<HousePosition> {
  const { manager } = contracts(network);
  const p = await publicClient(network).readContract({
    ...manager,
    functionName: "positions",
    args: [serial],
  });
  return { serial, tickLower: p[3], tickUpper: p[4], liquidity: p[5] };
}

/** The position manager's NFT token, as an EVM address. */
export async function positionNft(network: Network): Promise<Hex> {
  const { manager } = contracts(network);
  return publicClient(network).readContract({ ...manager, functionName: "nft" });
}

const whbarHelperAbi = parseAbi(["function unwrapWhbar(uint256 wad)"]);
/** `unwrapWhbar` used 808,166 gas on testnet (6 Dec), most of it the WHBAR contract's own token calls. */
const UNWRAP_GAS = 900_000n;
/** A standing WHBAR allowance to the helper (10 million HBAR in tinybars), so each unwrap needs no approve. */
const WHBAR_STANDING_ALLOWANCE = 10n ** 15n;

/** Turns all the WHBAR the signer holds back into HBAR through SaucerSwap's WHBAR helper; null when it holds none. */
export async function unwrapHeldWhbar(signer: Sender): Promise<SendResult | null> {
  const config = NETWORK_CONFIG[signer.network];
  const whbar = { address: entityIdToEvmAddress(config.whbar), abi: erc20Abi } as const;
  const helper = entityIdToEvmAddress(config.saucerswap.whbarHelper);
  const client = publicClient(signer.network);
  const held = await client.readContract({ ...whbar, functionName: "balanceOf", args: [signer.address] });
  if (held === 0n) return null;
  const allowance = await client.readContract({
    ...whbar,
    functionName: "allowance",
    args: [signer.address, helper],
  });
  if (allowance < held) {
    const approved = await signer.send(
      { ...whbar, functionName: "approve", args: [helper, WHBAR_STANDING_ALLOWANCE] },
      PRIORITY.admin,
    );
    if (approved.kind === "refused" || !approved.success) return approved;
  }
  return signer.send(
    { address: helper, abi: whbarHelperAbi, functionName: "unwrapWhbar", args: [held], gas: UNWRAP_GAS },
    PRIORITY.admin,
  );
}

export interface RangeMove {
  removed: SendResult;
  minted: SendResult | null;
  tickLower: number;
  tickUpper: number;
}

/**
 * Moves the House's liquidity to a new range around `centreUsd`: takes the old position out (its tokens come back
 * to the House as WHBAR and USDC, and the WHBAR is unwrapped to HBAR; the empty NFT stays with it, since burning one
 * needs an NFT allowance), then mints a new position from what the House can spare, keeping `keepTinybars` for its
 * float. Three or four transactions, each waiting for the one before.
 */
export async function moveRange(
  signer: Sender,
  position: HousePosition,
  centreUsd: number,
  rangeBps: number,
  keepTinybars: bigint,
): Promise<RangeMove> {
  const network = signer.network;
  const { manager, factory } = contracts(network);
  const client = publicClient(network);
  const key = whbarUsdcPoolKey(network);
  const pool = await readWhbarUsdcPool(network);
  if (!pool) throw new Error("The WHBAR/USDC pool isn't there");

  const out = amountsForLiquidity(
    pool.sqrtPriceX96,
    position.tickLower,
    position.tickUpper,
    position.liquidity,
  );
  const removed = await signer.send(
    {
      ...manager,
      functionName: "multicall",
      args: [
        [
          encodeFunctionData({
            abi: manager.abi,
            functionName: "decreaseLiquidity",
            args: [
              {
                tokenSN: position.serial,
                liquidity: position.liquidity,
                amount0Min: less(out.amount0, LIQUIDITY_SLIPPAGE_PERCENT),
                amount1Min: less(out.amount1, LIQUIDITY_SLIPPAGE_PERCENT),
                deadline: deadline(),
              },
            ],
          }),
          // Straight to the House: the testnet manager isn't associated with Circle's USDC, so collecting to the
          // manager (to unwrap and sweep from there) reverts with TOKEN_NOT_ASSOCIATED_TO_ACCOUNT (6 Dec). The
          // WHBAR is unwrapped after, through SaucerSwap's helper.
          encodeFunctionData({
            abi: manager.abi,
            functionName: "collect",
            args: [
              {
                tokenSN: position.serial,
                recipient: signer.address,
                amount0Max: maxUint128,
                amount1Max: maxUint128,
              },
            ],
          }),
        ],
      ],
    },
    PRIORITY.admin,
  );
  const spacing = await client.readContract({
    ...factory,
    functionName: "feeAmountTickSpacing",
    args: [key.fee],
  });
  const { tickLower, tickUpper } = rangeTicks(centreUsd, rangeBps, spacing, key.whbarIsToken0);
  if (removed.kind === "refused" || !removed.success) return { removed, minted: null, tickLower, tickUpper };
  const unwrapped = await unwrapHeldWhbar(signer);
  if (unwrapped && (unwrapped.kind === "refused" || !unwrapped.success)) {
    return { removed, minted: unwrapped, tickLower, tickUpper };
  }

  const mintFee = await tinycentsToTinybars(
    network,
    await client.readContract({ ...factory, functionName: "mintFee" }),
  );
  const balances = await balancesOf(network, signer.address);
  const spareTinybars = balances.tinybars - keepTinybars - mintFee - 1n;
  if (spareTinybars <= 0n || balances.usdc === 0n) return { removed, minted: null, tickLower, tickUpper };
  const whbarBudget = (spareTinybars * 100n) / (100n + MINT_HEADROOM_PERCENT);
  const [budget0, budget1] = key.whbarIsToken0 ? [whbarBudget, balances.usdc] : [balances.usdc, whbarBudget];
  const liquidity = liquidityForAmounts(pool.sqrtPriceX96, tickLower, tickUpper, budget0, budget1);
  const wanted = amountsForLiquidity(pool.sqrtPriceX96, tickLower, tickUpper, liquidity);
  const whbarWanted = key.whbarIsToken0 ? wanted.amount0 : wanted.amount1;
  const usdcWanted = key.whbarIsToken0 ? wanted.amount1 : wanted.amount0;
  const whbarDesired = (whbarWanted * (100n + MINT_HEADROOM_PERCENT)) / 100n;
  // biome-ignore lint/complexity/useMathMinMax: Math.min throws on bigints
  const usdcDesired = usdcWanted < balances.usdc ? usdcWanted : balances.usdc;

  const approved = await ensureAllowance(signer, manager.address, usdcDesired);
  if (approved && (approved.kind === "refused" || !approved.success)) {
    return { removed, minted: approved, tickLower, tickUpper };
  }
  const whbarMin = less(whbarWanted, LIQUIDITY_SLIPPAGE_PERCENT);
  const usdcMin = less(usdcWanted, LIQUIDITY_SLIPPAGE_PERCENT);
  const minted = await signer.send(
    {
      ...manager,
      functionName: "multicall",
      args: [
        [
          encodeFunctionData({
            abi: manager.abi,
            functionName: "mint",
            args: [
              {
                token0: key.token0,
                token1: key.token1,
                fee: key.fee,
                tickLower,
                tickUpper,
                amount0Desired: key.whbarIsToken0 ? whbarDesired : usdcDesired,
                amount1Desired: key.whbarIsToken0 ? usdcDesired : whbarDesired,
                amount0Min: key.whbarIsToken0 ? whbarMin : usdcMin,
                amount1Min: key.whbarIsToken0 ? usdcMin : whbarMin,
                recipient: signer.address,
                deadline: deadline(),
              },
            ],
          }),
          encodeFunctionData({ abi: manager.abi, functionName: "refundETH" }),
        ],
      ],
      value: tinybarsToWeibars(mintFee + 1n + whbarDesired),
      gas: SAUCER_MINT_GAS,
    },
    PRIORITY.admin,
  );
  return { removed, minted, tickLower, tickUpper };
}
