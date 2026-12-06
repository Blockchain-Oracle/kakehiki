/**
 * Read-only check of the House's arithmetic against the live testnet, sending nothing:
 *  1. the trade that brings our pool to the oracle (`tradeToPrice`), quoted by SaucerSwap's QuoterV2 with the
 *     oracle as the price limit: where the pool would land, and how much of the input it would use;
 *  2. the House's position, its range in dollars, and the pool rules' verdict on it;
 *  3. a decision and an execution record built for real values: their size, and that the chain check reads them.
 *
 *   cd apps/worker && pnpm exec tsx src/spike/house-dry.ts
 */
import { decidePool, tiltFor } from "@kakehiki/agents";
import {
  ASSETS,
  brokenAt,
  CADENCES,
  decisionRecord,
  entityIdToEvmAddress,
  executionRecord,
  HOUSE_RULES,
  MAX_RECORD_BYTES,
  NETWORK_CONFIG,
  roundBookAbi,
  SUPRA_PAIRS,
  sha256,
} from "@kakehiki/core";
import {
  fetchSupraProof,
  publicClient,
  rangeUsd,
  readWhbarUsdcPool,
  saucerRouterAbi,
  tinybarsToWeibars,
  tradeToPrice,
  usdPerHbarToSqrtPriceX96,
} from "@kakehiki/hedera";
import { houseNftSerials } from "../house/positions";
import { balancesOf, poolTradeSize, readPosition } from "../house/saucer";
import { marketOf } from "../market";

const network = "testnet";
const HOUSE = "0.0.11736076";
const HOUSE_EVM = "0xeB10c636a090D8ABD41607FeAc2A071DA48b39a4";

const pool = await readWhbarUsdcPool(network);
if (!pool) throw new Error("no pool");
const proof = await fetchSupraProof(network, [SUPRA_PAIRS.HBAR]);
const hbar = proof.observations.find((o) => o.pair === SUPRA_PAIRS.HBAR);
if (!hbar) throw new Error("no HBAR observation");
const oracleUsd = Number(hbar.price) / 10 ** hbar.decimals;
const target = usdPerHbarToSqrtPriceX96(hbar.price, hbar.decimals, pool.whbarIsToken0);
const drift = ((pool.usdPerHbar - oracleUsd) / oracleUsd) * 10_000;
console.log(
  `pool $${pool.usdPerHbar.toFixed(7)} · oracle $${oracleUsd.toFixed(7)} · drift ${drift.toFixed(1)} bps · L ${pool.liquidity}`,
);

const move = tradeToPrice(pool.liquidity, pool.sqrtPriceX96, target, pool.fee);
const whbarIn = (move.tokenIn === "token0") === pool.whbarIsToken0;
const whbar = pool.whbarIsToken0 ? pool.token0 : pool.token1;
const usdc = pool.whbarIsToken0 ? pool.token1 : pool.token0;
console.log(`trade: ${move.amountIn} ${whbarIn ? "tinybars" : "USDC units"} in, ≈ ${move.amountOut} out`);
// SaucerSwap's QuoterV2 can't quote this pool: it would receive our USDC, and it isn't associated with it
// (TOKEN_NOT_ASSOCIATED_TO_ACCOUNT). So the router's own swap is simulated as the House (an eth_call, nothing
// signed): with twice the input and the oracle as the limit, the swap stops at the oracle and pays out exactly
// what moving there is worth; with our input alone it should pay the same, which shows the input is enough.
if (move.amountIn > 0n && whbarIn) {
  const router = entityIdToEvmAddress(NETWORK_CONFIG[network].saucerswap.v2SwapRouter);
  const swapOut = async (amountIn: bigint) =>
    (
      await publicClient(network).simulateContract({
        account: HOUSE_EVM,
        address: router,
        abi: saucerRouterAbi,
        functionName: "exactInputSingle",
        args: [
          {
            tokenIn: whbar,
            tokenOut: usdc,
            fee: pool.fee,
            recipient: HOUSE_EVM,
            deadline: BigInt(Math.floor(Date.now() / 1000) + 120),
            amountIn,
            amountOutMinimum: 0n,
            sqrtPriceLimitX96: target,
          },
        ],
        value: tinybarsToWeibars(amountIn),
      })
    ).result;
  const [toLimit, exact, short] = await Promise.all([
    swapOut(move.amountIn * 2n),
    swapOut(move.amountIn),
    swapOut((move.amountIn * 99n) / 100n),
  ]);
  console.log(
    `router, to the limit with 2× input: ${toLimit} out · our input: ${exact} · 1% less input: ${short} · estimate ${move.amountOut}`,
  );
} else if (move.amountIn > 0n) {
  console.log("trade is USDC in; the House holds no USDC yet, so it can't be simulated as the House");
}

const balances = await balancesOf(network, HOUSE_EVM);
const keep = BigInt(HOUSE_RULES.float.targetHbar) * 100_000_000n;
const spareTinybars = balances.tinybars > keep ? balances.tinybars - keep : 0n;
const back = poolTradeSize(pool, target, { maxHbarIn: spareTinybars, maxUsdcIn: balances.usdc });
const worthUsd = back.whbarIn ? (Number(back.amountIn) / 1e8) * oracleUsd : Number(back.amountIn) / 1e6;
console.log(`the trade back to the oracle: $${worthUsd.toFixed(4)} ${back.whbarIn ? "HBAR" : "USDC"} in`);
const serials = await houseNftSerials(network, HOUSE);
for (const serial of serials) {
  const p = await readPosition(network, serial);
  const [low, high] = rangeUsd(p.tickLower, p.tickUpper, pool.whbarIsToken0);
  console.log(`position #${serial}: $${low.toFixed(6)}–$${high.toFixed(6)}, L ${p.liquidity}`);
  const verdict = decidePool({
    poolUsd: pool.usdPerHbar,
    oracleUsd,
    oracleAgeMs: Date.now() - hbar.timestampMs,
    range: { lowUsd: low, highUsd: high, liquidity: p.liquidity },
    spare: { tinybars: spareTinybars, usdc: balances.usdc },
    tradeUsd: worthUsd,
    jobsWaiting: false,
  });
  console.log(`pool rules: ${verdict ? `${verdict.kind} · ${verdict.why}` : "nothing to do"}`);
}

const decision = decisionRecord(
  {
    agent: HOUSE,
    n: 12_345,
    ts: Date.now(),
    outcome: "act",
    action: "set_spread",
    market: "HBAR",
    size: "40000000000000000",
    px: "25000000000000000",
    why: "x".repeat(250),
    checks: [
      { name: "loss of principal", limit: "step 1", value: "5.20%", pass: true },
      { name: "fast market", limit: "1.00% from Chainlink", value: "no fresh Chainlink", pass: true },
      { name: "spread bounds", limit: "2.50%–10.00%", value: "4.00%", pass: true },
      { name: "returns", limit: `≥ ${HOUSE_RULES.sigma.minSamples}`, value: "359", pass: true },
    ],
    feeds: [{ src: `supra:${SUPRA_PAIRS.HBAR}`, price: hbar.price.toString(), ms: hbar.timestampMs }],
    inputs: await sha256("{}"),
    model: null,
  },
  null,
);
const execution = executionRecord(
  {
    agent: HOUSE,
    ref: 12_345,
    ts: Date.now(),
    status: "done",
    tx: `0x${"ab".repeat(32)}`,
    fee: "0.093412",
    fill: "x".repeat(120),
  },
  await sha256(decision),
);
const size = (s: string) => new TextEncoder().encode(s).length;
console.log(
  `records: decision ${size(decision)} B, execution ${size(execution)} B (max ${MAX_RECORD_BYTES})`,
);
console.log(
  `chain whole: ${(await brokenAt([decision, execution])) === null}; tampered caught at: ${await brokenAt([decision.replace("5.20%", "5.21%"), execution])}`,
);

// The next lane's tie tilt per series (D38), from the chain's σ and half step and the oracle's price now.
const market = marketOf(network);
if (!market) throw new Error("no testnet deployment");
const book = { address: market.contracts.RoundBook.address, abi: roundBookAbi } as const;
const client = publicClient(network);
const all = await fetchSupraProof(
  network,
  ASSETS.map((a) => SUPRA_PAIRS[a]),
);
for (const [i, asset] of ASSETS.entries()) {
  const o = all.observations.find((x) => x.pair === SUPRA_PAIRS[asset]);
  if (!o) continue;
  const usd = Number(o.price) / 10 ** o.decimals;
  const [sigma, halfStep] = await Promise.all([
    client.readContract({ ...book, functionName: "sigmaBps", args: [i] }),
    client.readContract({ ...book, functionName: "halfStep", args: [i] }),
  ]);
  for (const cadence of Object.values(CADENCES)) {
    const onChain = await client.readContract({ ...book, functionName: "tilt", args: [i, cadence] });
    const { tilt, raw } = tiltFor(usd, halfStep, sigma, cadence);
    console.log(
      `${asset} ${cadence / 60}m: $${usd} σ ${sigma} half step ${Number(halfStep) / 1e18} → tilt ${(raw * 100).toFixed(3)}¢ (${tilt}); chain ${onChain}`,
    );
  }
}
