/**
 * The House lends test USDC on the borrow market (S05 "lending liquidity supplied"): a sized allowance to Morpho,
 * then `supply` for the House. Prints the market's supply and borrow after. Keys from the environment only.
 * Usage: tsx src/spike/lend.ts <usd>
 */
import { BORROW, entityIdToEvmAddress, morphoAbi, NETWORK_CONFIG, usd } from "@kakehiki/core";
import { EvmSigner, PRIORITY, publicClient } from "@kakehiki/hedera";
import { erc20Abi, type Hex } from "viem";

const amount = Number(process.argv[2]);
const key = process.env.KAKEHIKI_HOUSE_TESTNET_KEY;
const market = BORROW.testnet;
if (!(amount > 0) || !key || !market)
  throw new Error("usage: lend.ts <usd> (with KAKEHIKI_HOUSE_TESTNET_KEY set)");
const signer = new EvmSigner("testnet", (key.startsWith("0x") ? key : `0x${key}`) as Hex);
const config = NETWORK_CONFIG.testnet;
const usdc = entityIdToEvmAddress(config.usdc) as Hex;
const params = {
  loanToken: usdc,
  collateralToken: entityIdToEvmAddress(config.whbar) as Hex,
  oracle: market.oracle.address,
  irm: market.irm,
  lltv: BigInt(market.lltv),
} as const;

const approved = await signer.send(
  { address: usdc, abi: erc20Abi, functionName: "approve", args: [market.Morpho.address, usd(amount)] },
  PRIORITY.admin,
);
if (approved.kind !== "mined" || !approved.success) throw new Error(`approve: ${JSON.stringify(approved)}`);
console.log("approve", approved.hash);
const supplied = await signer.send(
  {
    address: market.Morpho.address,
    abi: morphoAbi,
    functionName: "supply",
    args: [params, usd(amount), 0n, signer.address, "0x"],
  },
  PRIORITY.admin,
);
if (supplied.kind !== "mined" || !supplied.success) throw new Error(`supply: ${JSON.stringify(supplied)}`);
console.log("supply", supplied.hash);
const m = await publicClient("testnet").readContract({
  address: market.Morpho.address,
  abi: morphoAbi,
  functionName: "market",
  args: [market.marketId as Hex],
});
console.log("market supply", Number(m[0]) / 1e6, "USDC · borrowed", Number(m[2]) / 1e6);
process.exit(0);
