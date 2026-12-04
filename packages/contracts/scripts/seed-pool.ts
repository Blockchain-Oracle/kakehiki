/**
 * Testnet only: creates our WHBAR/USDC pool on SaucerSwap V2 at the oracle price, gives it a price history for
 * time-weighted reads, and adds a liquidity position from the owner's USDC and HBAR. No SaucerSwap pool holds Circle
 * USDC on testnet (spike.md #7); mainnet uses SaucerSwap's own pool on the same fee tier, so the code that swaps
 * is the same on both networks.
 *
 * The position is minted to the House agent, which swaps on this pool for its HBAR float and, with no arbitrage on
 * testnet, is the one able to move the position as the price moves. Running it again adds another position around
 * the oracle price, refused while the pool is more than 1% away from it. The key is never printed.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm run seed-pool --network testnet --usdc 6 --range 15
 */
import { parseArgs } from "node:util";
import {
  entityIdToEvmAddress,
  NETWORK_CONFIG,
  NETWORKS,
  roundBookAbi,
  SUPRA_PAIRS,
  USDC_DECIMALS,
} from "@kakehiki/core";
import {
  contractIdOf,
  deviationBps,
  fetchSupraProof,
  observationToNumber,
  PRIORITY,
  publicClient,
  readChainlink,
  readWhbarUsdcPool,
  saucerFactoryAbi,
  saucerPoolAbi,
  saucerPositionManagerAbi,
  tickToUsdPerHbar,
  tinybarsToWeibars,
  tinycentsToTinybars,
  untilMirrored,
  usdPerHbarToSqrtPriceX96,
  usdPerHbarToTick,
  WHBAR_DECIMALS,
  weibarsToHbar,
  whbarUsdcPoolKey,
} from "@kakehiki/hedera";
import {
  encodeFunctionData,
  erc20Abi,
  erc721Abi,
  formatUnits,
  isAddressEqual,
  parseEventLogs,
  parseUnits,
} from "viem";
import { z } from "zod";
import { ownerOf, report } from "./owner";

/** Supra's observation must be this fresh, and Chainlink within this of it, before a price is written to a pool. */
const MAX_ORACLE_AGE_MS = 60_000;
const MAX_ORACLE_GAP_BPS = 200;
/** An existing pool must be this close to the oracle before more liquidity goes in at its price. */
const MAX_POOL_GAP_BPS = 100;
/** Extra HBAR sent above the computed amount; the position manager refunds what isn't used. */
const HBAR_HEADROOM_PERCENT = 2n;
/** HBAR the owner keeps for gas after paying for the pool. */
const GAS_RESERVE_TINYBARS = 5n * 10n ** 8n;
const DEADLINE_S = 600;
/**
 * The relay can't estimate a position mint (its simulation gives the NFT a different serial and reverts), so the
 * mint goes with a fixed limit. Measured on testnet (tx 0xc04d307b…, out of gas at 1.5M): the pool mint 344k, the
 * HTS NFT mint 283k, and the NFT's transfer to an account not yet associated with it 719k (the automatic
 * association is charged as gas). Hedera charges at least 80% of the limit, so it stays close to that.
 */
const MINT_GAS = 2_200_000n;

const { values } = parseArgs({
  options: {
    network: { type: "string" },
    usdc: { type: "string" },
    range: { type: "string", default: "15" },
    observations: { type: "string", default: "64" },
  },
});
const network = z.enum(NETWORKS).parse(values.network);
if (network === "mainnet")
  throw new Error("Mainnet swaps on SaucerSwap's own WHBAR/USDC pool; this is for testnet");
const usdcIn = parseUnits(
  z
    .string()
    .regex(/^\d+(\.\d{1,6})?$/)
    .parse(values.usdc),
  USDC_DECIMALS,
);
const rangePct = z.coerce.number().min(1).max(90).parse(values.range);
const observations = z.coerce.number().int().min(1).max(1_000).parse(values.observations);
if (usdcIn <= 0n) throw new Error("--usdc must be more than zero");

const { owner, deployment } = ownerOf(network);
const client = publicClient(network);
const config = NETWORK_CONFIG[network];
const key = whbarUsdcPoolKey(network);
const factory = {
  address: entityIdToEvmAddress(config.saucerswap.v2Factory),
  abi: saucerFactoryAbi,
} as const;
const manager = {
  address: entityIdToEvmAddress(config.saucerswap.v2PositionManager),
  abi: saucerPositionManagerAbi,
} as const;
const usdc = { address: entityIdToEvmAddress(config.usdc), abi: erc20Abi } as const;
const fmtUsdc = (v: bigint) => `${formatUnits(v, USDC_DECIMALS)} USDC`;
const fmtHbar = (tinybars: bigint) => `${formatUnits(tinybars, WHBAR_DECIMALS)} HBAR`;
const pctGap = (a: number, b: number) => (Math.abs(a - b) / b) * 100;

// The oracle price: the market's own Supra pair, checked against Chainlink.
const proof = await fetchSupraProof(network, [SUPRA_PAIRS.HBAR]);
const observation = proof.observations.find((o) => o.pair === SUPRA_PAIRS.HBAR);
if (!observation) throw new Error(`Supra's proof has no HBAR pair ${SUPRA_PAIRS.HBAR}`);
if (Date.now() - observation.timestampMs > MAX_ORACLE_AGE_MS) {
  throw new Error(`Supra's HBAR price is ${Math.round((Date.now() - observation.timestampMs) / 1000)} s old`);
}
const chainlink = await readChainlink(network, "HBAR");
const oracleGapBps = deviationBps(
  observation.price,
  observation.decimals,
  chainlink.answer,
  chainlink.decimals,
);
if (oracleGapBps > MAX_ORACLE_GAP_BPS) {
  throw new Error(`Supra and Chainlink disagree on HBAR by ${oracleGapBps} bps; not pricing a pool on that`);
}
const oracleUsd = observationToNumber(observation);
console.log(
  `oracle: HBAR $${oracleUsd} (Supra pair ${SUPRA_PAIRS.HBAR}; Chainlink ${oracleGapBps} bps away)`,
);

const house = await client.readContract({
  address: deployment.contracts.RoundBook.address,
  abi: roundBookAbi,
  functionName: "house",
});

// 1. The pool, created and initialised at the oracle price if it doesn't exist yet.
let pool = await readWhbarUsdcPool(network);
if (!pool || pool.sqrtPriceX96 === 0n) {
  const createFee = pool
    ? 0n
    : await tinycentsToTinybars(
        network,
        await client.readContract({ ...factory, functionName: "poolCreateFee" }),
      );
  const sqrtPriceX96 = usdPerHbarToSqrtPriceX96(observation.price, observation.decimals, key.whbarIsToken0);
  const calls = [
    encodeFunctionData({
      abi: manager.abi,
      functionName: "createAndInitializePoolIfNecessary",
      args: [key.token0, key.token1, key.fee, sqrtPriceX96],
    }),
    encodeFunctionData({ abi: manager.abi, functionName: "refundETH" }),
  ];
  report(
    `create the WHBAR/USDC ${key.fee / 10_000}% pool at $${oracleUsd} (fee ${fmtHbar(createFee)})`,
    await owner.send(
      { ...manager, functionName: "multicall", args: [calls], value: tinybarsToWeibars(createFee + 1n) },
      PRIORITY.admin,
    ),
  );
  pool = await readWhbarUsdcPool(network);
  if (!pool || pool.sqrtPriceX96 === 0n) throw new Error("The pool still isn't initialised on chain");
} else if (pctGap(pool.usdPerHbar, oracleUsd) * 100 > MAX_POOL_GAP_BPS) {
  throw new Error(
    `The pool prices HBAR at $${pool.usdPerHbar}, ${pctGap(pool.usdPerHbar, oracleUsd).toFixed(2)}% from the oracle`,
  );
}
console.log(`pool ${pool.address}: HBAR $${pool.usdPerHbar.toFixed(6)}, tick ${pool.tick}`);

// 2. A price history long enough for time-weighted reads (the order vault's guard).
if (pool.observationCardinalityNext < observations) {
  report(
    `keep ${observations} price observations`,
    await owner.send(
      {
        address: pool.address,
        abi: saucerPoolAbi,
        functionName: "increaseObservationCardinalityNext",
        args: [observations],
      },
      PRIORITY.admin,
    ),
  );
}

// 3. The position: oracle ÷ (1 + range) to oracle × (1 + range), equal value on each side.
const spacing = await client.readContract({
  ...factory,
  functionName: "feeAmountTickSpacing",
  args: [key.fee],
});
const centre = usdPerHbarToTick(pool.usdPerHbar, key.whbarIsToken0);
const halfWidth = Math.log(1 + rangePct / 100) / Math.log(1.0001);
const tickLower = Math.floor((centre - halfWidth) / spacing) * spacing;
const tickUpper = Math.ceil((centre + halfWidth) / spacing) * spacing;
const s = Number(pool.sqrtPriceX96) / 2 ** 96;
const sLower = 1.0001 ** (tickLower / 2);
const sUpper = 1.0001 ** (tickUpper / 2);
const liquidity = key.whbarIsToken0 ? Number(usdcIn) / (s - sLower) : Number(usdcIn) / (1 / s - 1 / sUpper);
const whbarNeeded = BigInt(
  Math.ceil(key.whbarIsToken0 ? liquidity * (1 / s - 1 / sUpper) : liquidity * (s - sLower)),
);
const whbarDesired = (whbarNeeded * (100n + HBAR_HEADROOM_PERCENT)) / 100n;
const [usdLow, usdHigh] = [
  tickToUsdPerHbar(tickLower, key.whbarIsToken0),
  tickToUsdPerHbar(tickUpper, key.whbarIsToken0),
].sort((a, b) => a - b);
console.log(`range: $${usdLow?.toFixed(6)} to $${usdHigh?.toFixed(6)} (ticks ${tickLower} to ${tickUpper})`);
console.log(`needs ${fmtUsdc(usdcIn)} and ${fmtHbar(whbarNeeded)}`);

const mintFee = await tinycentsToTinybars(
  network,
  await client.readContract({ ...factory, functionName: "mintFee" }),
);
const value = mintFee + 1n + whbarDesired;
const [usdcBalance, hbarBalance] = await Promise.all([
  client.readContract({ ...usdc, functionName: "balanceOf", args: [owner.address] }),
  client.getBalance({ address: owner.address }),
]);
if (usdcBalance < usdcIn)
  throw new Error(`The owner holds ${fmtUsdc(usdcBalance)}, less than ${fmtUsdc(usdcIn)}`);
if (hbarBalance < tinybarsToWeibars(value + GAS_RESERVE_TINYBARS)) {
  throw new Error(
    `The owner holds ${weibarsToHbar(hbarBalance)} HBAR; this needs ${fmtHbar(value)} and a gas reserve`,
  );
}

const allowance = await client.readContract({
  ...usdc,
  functionName: "allowance",
  args: [owner.address, manager.address],
});
if (allowance < usdcIn) {
  report(
    `approve ${fmtUsdc(usdcIn)} to the position manager`,
    await owner.send({ ...usdc, functionName: "approve", args: [manager.address, usdcIn] }, PRIORITY.admin),
  );
}

const usdcMin = (usdcIn * 99n) / 100n;
const whbarMin = (whbarNeeded * 97n) / 100n;
const mintParams = {
  token0: key.token0,
  token1: key.token1,
  fee: key.fee,
  tickLower,
  tickUpper,
  amount0Desired: key.whbarIsToken0 ? whbarDesired : usdcIn,
  amount1Desired: key.whbarIsToken0 ? usdcIn : whbarDesired,
  amount0Min: key.whbarIsToken0 ? whbarMin : usdcMin,
  amount1Min: key.whbarIsToken0 ? usdcMin : whbarMin,
  recipient: house,
  deadline: BigInt(Math.floor(Date.now() / 1000) + DEADLINE_S),
} as const;
const minted = report(
  `add liquidity for the House (mint fee ${fmtHbar(mintFee)})`,
  await owner.send(
    {
      ...manager,
      functionName: "multicall",
      args: [
        [
          encodeFunctionData({ abi: manager.abi, functionName: "mint", args: [mintParams] }),
          encodeFunctionData({ abi: manager.abi, functionName: "refundETH" }),
        ],
      ],
      value: tinybarsToWeibars(value),
      gas: MINT_GAS,
    },
    PRIORITY.admin,
  ),
);

// 4. Checked on chain: the position, its owner, and the pool's price and liquidity after.
const [event] = parseEventLogs({
  abi: manager.abi,
  logs: minted.receipt.logs,
  eventName: "IncreaseLiquidity",
});
if (!event) throw new Error("The mint left no IncreaseLiquidity event");
const serial = event.args.tokenId;
const [usdcUsed, whbarUsed] = key.whbarIsToken0
  ? [event.args.amount1, event.args.amount0]
  : [event.args.amount0, event.args.amount1];
const nft = await client.readContract({ ...manager, functionName: "nft" });
const [holder, position, after] = await Promise.all([
  client.readContract({ address: nft, abi: erc721Abi, functionName: "ownerOf", args: [serial] }),
  client.readContract({ ...manager, functionName: "positions", args: [serial] }),
  readWhbarUsdcPool(network),
]);
if (!isAddressEqual(holder, house))
  throw new Error(`Position #${serial} belongs to ${holder}, not the House ${house}`);
if (position[3] !== tickLower || position[4] !== tickUpper || position[5] !== event.args.liquidity) {
  throw new Error(`Position #${serial} on chain doesn't match the mint`);
}
if (!after || after.liquidity === 0n) throw new Error("The pool shows no liquidity in range after the mint");
const poolId = await untilMirrored("the pool contract", () => contractIdOf(network, after.address));
console.log(
  `position #${serial} (NFT ${nft}) for the House ${house}: ${fmtUsdc(usdcUsed)} + ${fmtHbar(whbarUsed)}, liquidity ${event.args.liquidity}`,
);
console.log(
  `pool ${poolId} at $${after.usdPerHbar.toFixed(6)} (${(pctGap(after.usdPerHbar, oracleUsd) * 100).toFixed(1)} bps from the oracle), ` +
    `${after.observationCardinalityNext} observations · ${config.hashscanUrl}/contract/${poolId}`,
);
