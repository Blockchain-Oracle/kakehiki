import { NETWORK_CONFIG, type Network } from "@kakehiki/core";
import { decodeAbiParameters, type Hex } from "viem";

/**
 * Supra DORA pull proofs. `POST /get_proof` with `{ pair_indexes, chain_type: "evm" }` returns
 * `{ pair_indexes, proof_bytes }`; no key; the server only serves the latest price (no "price at T" call).
 * Format and endpoints: context/10-build/research/02-prices-news-live-data.md §2b
 * (github.com/Entropy-Foundation/oracle-pull-example, docs.supra.com pull-oracle).
 */
const PROOF_ABI = [
  {
    type: "tuple",
    components: [
      {
        name: "data",
        type: "tuple[]",
        components: [
          { name: "committeeId", type: "uint64" },
          { name: "root", type: "bytes32" },
          { name: "sigs", type: "uint256[2]" },
          {
            name: "committeeData",
            type: "tuple",
            components: [
              {
                name: "committeeFeed",
                type: "tuple[]",
                components: [
                  { name: "pair", type: "uint32" },
                  { name: "price", type: "uint128" },
                  { name: "timestamp", type: "uint64" },
                  { name: "decimals", type: "uint16" },
                  { name: "round", type: "uint64" },
                ],
              },
              { name: "proof", type: "bytes32[]" },
              { name: "flags", type: "bool[]" },
            ],
          },
        ],
      },
    ],
  },
] as const;

export interface SupraObservation {
  pair: number;
  /** Price scaled by 10^decimals. */
  price: bigint;
  decimals: number;
  /** Unix milliseconds of the signed round. */
  timestampMs: number;
  round: bigint;
}

export interface SupraProof {
  network: Network;
  /** The bytes to pass to `verifyOracleProofV2` on-chain. */
  proofBytes: Hex;
  observations: SupraObservation[];
  receivedAtMs: number;
}

const REQUEST_TIMEOUT_MS = 4_000;

export async function fetchSupraProof(network: Network, pairs: readonly number[]): Promise<SupraProof> {
  const { restUrl } = NETWORK_CONFIG[network].supra;
  const response = await fetch(`${restUrl}/get_proof`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pair_indexes: pairs, chain_type: "evm" }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Supra ${network} get_proof answered HTTP ${response.status}`);
  }
  const body = (await response.json()) as { proof_bytes?: string };
  if (!body.proof_bytes) throw new Error(`Supra ${network} get_proof returned no proof_bytes`);
  const proofBytes = (body.proof_bytes.startsWith("0x") ? body.proof_bytes : `0x${body.proof_bytes}`) as Hex;
  return { network, proofBytes, observations: decodeSupraProof(proofBytes), receivedAtMs: Date.now() };
}

/** Reads the signed observations out of a proof. Off-chain only: the contract verifies signatures. */
export function decodeSupraProof(proofBytes: Hex): SupraObservation[] {
  const [outer] = decodeAbiParameters(PROOF_ABI, proofBytes);
  return outer.data.flatMap((committee) =>
    committee.committeeData.committeeFeed.map((feed) => ({
      pair: feed.pair,
      price: feed.price,
      decimals: feed.decimals,
      timestampMs: Number(feed.timestamp),
      round: feed.round,
    })),
  );
}

/** A price as a JavaScript number, for display only; money paths keep the bigint. */
export function observationToNumber(observation: SupraObservation): number {
  return Number(observation.price) / 10 ** observation.decimals;
}
