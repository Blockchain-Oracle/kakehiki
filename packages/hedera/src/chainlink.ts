import { type Asset, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import { parseAbi } from "viem";
import { publicClient } from "./evm";

const FEED_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() view returns (uint8)",
]);

export interface ChainlinkAnswer {
  asset: Asset;
  roundId: bigint;
  /** The feed's answer scaled by 10^decimals. */
  answer: bigint;
  decimals: number;
  /** Unix seconds of the feed's last update. */
  updatedAt: number;
}

/**
 * The Chainlink USD feed for an asset, read the way `PriceGate` reads it for its bands (D43): the settlement band
 * applies when the answer is under a day old, the quoting band when it is under ten minutes old.
 */
export async function readChainlink(network: Network, asset: Asset): Promise<ChainlinkAnswer> {
  const client = publicClient(network);
  const address = NETWORK_CONFIG[network].chainlink[asset];
  const [round, decimals] = await Promise.all([
    client.readContract({ address, abi: FEED_ABI, functionName: "latestRoundData" }),
    client.readContract({ address, abi: FEED_ABI, functionName: "decimals" }),
  ]);
  return { asset, roundId: round[0], answer: round[1], decimals, updatedAt: Number(round[3]) };
}

/** |a − b| / b in basis points, both prices brought to 18 decimals first. */
export function deviationBps(a: bigint, aDecimals: number, b: bigint, bDecimals: number): number {
  const a18 = a * 10n ** BigInt(18 - aDecimals);
  const b18 = b * 10n ** BigInt(18 - bDecimals);
  if (b18 <= 0n) return Number.POSITIVE_INFINITY;
  const gap = a18 > b18 ? a18 - b18 : b18 - a18;
  return Number((gap * 10_000n) / b18);
}
