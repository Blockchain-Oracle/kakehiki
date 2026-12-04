import { ASSETS, type Network, SUPRA_PAIRS } from "@kakehiki/core";
import type { PriceRow } from "@kakehiki/db";
import type { SupraProof } from "@kakehiki/hedera";

/** Turns one proof into one row per asset we trade; pairs we don't trade are ignored. */
export function proofToRows(network: Network, proof: SupraProof): PriceRow[] {
  return ASSETS.flatMap((asset) => {
    const observation = proof.observations.find((o) => o.pair === SUPRA_PAIRS[asset]);
    if (!observation) return [];
    return [
      {
        net: network,
        asset,
        observedMs: observation.timestampMs,
        price: observation.price,
        decimals: observation.decimals,
        round: Number(observation.round),
        receivedMs: proof.receivedAtMs,
      },
    ];
  });
}
