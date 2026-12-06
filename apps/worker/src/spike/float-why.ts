/**
 * Read-only: why the House's USDC→HBAR float swap is refused. Simulates the same router multicall from the House's
 * address with the mirror node's EVM (eth_estimateGas), at the size the House asks, then at smaller sizes, and prints
 * the pool against the oracle. Sends nothing.
 *
 *   cd apps/worker && pnpm exec tsx src/spike/float-why.ts
 */
import { entityIdToEvmAddress, NETWORK_CONFIG, SUPRA_PAIRS } from "@kakehiki/core";
import {
  fetchSupraProof,
  publicClient,
  readWhbarUsdcPool,
  saucerRouterAbi,
  whbarUsdcPoolKey,
} from "@kakehiki/hedera";
import { decodeFunctionResult, encodeFunctionData, erc20Abi } from "viem";
import { houseNftSerials } from "../house/positions";
import { readPosition } from "../house/saucer";

const network = "testnet";
const HOUSE_EVM = "0xeB10c636a090D8ABD41607FeAc2A071DA48b39a4";
const config = NETWORK_CONFIG[network];
const router = entityIdToEvmAddress(config.saucerswap.v2SwapRouter);
const usdcAddr = entityIdToEvmAddress(config.usdc);
const client = publicClient(network);
const key = whbarUsdcPoolKey(network);
const whbar = key.whbarIsToken0 ? key.token0 : key.token1;
const usdc = key.whbarIsToken0 ? key.token1 : key.token0;

const pool = await readWhbarUsdcPool(network);
const proof = await fetchSupraProof(network, [SUPRA_PAIRS.HBAR]);
const o = proof.observations.find((x) => x.pair === SUPRA_PAIRS.HBAR);
if (!pool || !o) throw new Error("no pool or oracle");
const oracle = Number(o.price) / 10 ** o.decimals;
console.log(
  "pool",
  pool.usdPerHbar.toFixed(6),
  "oracle",
  oracle.toFixed(6),
  "L",
  pool.liquidity,
  "fee",
  key.fee,
);
console.log("usdc", usdc, "config", usdcAddr, "whbar", whbar, "pool", pool.address);
const [pw, pu] = await Promise.all([
  client.readContract({ address: whbar, abi: erc20Abi, functionName: "balanceOf", args: [pool.address] }),
  client.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [pool.address] }),
]);
console.log("pool holds", Number(pw) / 1e8, "WHBAR and", Number(pu) / 1e6, "USDC");
for (const serial of await houseNftSerials(network, "0.0.11736076")) {
  const pos = await readPosition(network, serial);
  console.log(
    "House position",
    serial,
    JSON.stringify(pos, (_k, v) => (typeof v === "bigint" ? v.toString() : v)),
  );
}
const bal = await client.readContract({
  address: usdcAddr,
  abi: erc20Abi,
  functionName: "balanceOf",
  args: [HOUSE_EVM],
});
const allow = await client.readContract({
  address: usdcAddr,
  abi: erc20Abi,
  functionName: "allowance",
  args: [HOUSE_EVM, router],
});
console.log("House USDC", Number(bal) / 1e6, "allowance to router", Number(allow) / 1e6);

for (const usdcIn of [2_150_000n, 1_000_000n, 400_000n]) {
  for (const min of [0n, BigInt(Math.floor((Number(usdcIn) / 1e6 / oracle) * 0.99 * 1e8))]) {
    const data = encodeFunctionData({
      abi: saucerRouterAbi,
      functionName: "multicall",
      args: [
        [
          encodeFunctionData({
            abi: saucerRouterAbi,
            functionName: "exactInputSingle",
            args: [
              {
                tokenIn: usdc,
                tokenOut: whbar,
                fee: key.fee,
                recipient: router,
                deadline: BigInt(Math.floor(Date.now() / 1000) + 120),
                amountIn: usdcIn,
                amountOutMinimum: min,
                sqrtPriceLimitX96: 0n,
              },
            ],
          }),
          encodeFunctionData({ abi: saucerRouterAbi, functionName: "unwrapWHBAR", args: [min, HOUSE_EVM] }),
        ],
      ],
    });
    const label = `${Number(usdcIn) / 1e6} USDC, min ${Number(min) / 1e8} HBAR`;
    try {
      const gas = await client.estimateGas({ account: HOUSE_EVM, to: router, data });
      const out = await client.call({ account: HOUSE_EVM, to: router, data });
      const results = out.data
        ? decodeFunctionResult({ abi: saucerRouterAbi, functionName: "multicall", data: out.data })
        : [];
      const got = results[0] ? BigInt(results[0].slice(0, 66)) : 0n;
      console.log(
        label,
        "→ ok, gas",
        gas,
        "receives",
        Number(got) / 1e8,
        "HBAR, oracle says",
        Number(usdcIn) / 1e6 / oracle,
      );
    } catch (e) {
      console.log(label, "→", (e as Error).message.split("\n").slice(0, 4).join(" | "));
    }
  }
}
