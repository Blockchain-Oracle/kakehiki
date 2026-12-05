import {
  type Asset,
  CADENCES,
  type Cadence,
  currentDeployment,
  NETWORK_CONFIG,
  type Network,
  SUPRA_PAIRS,
} from "@kakehiki/core";
import { type BoundaryPriceRow, type BoundaryProofRow, boundaryEvidence, roundsStarting } from "@kakehiki/db";
import { decodeSupraProof } from "@kakehiki/hedera/supra";
import { bytesToHex, decodeFunctionResult, encodeFunctionData, type Hex, parseAbi } from "viem";
import { z } from "zod";
import { db } from "./db";

/** One boundary of a round: the price it was settled or judged on, and every record of it. */
export interface BoundaryProof {
  boundaryMs: number;
  /** PriceGate's record, when the round had positions: the price the contract settles on. */
  chain: {
    price: string;
    decimals: number;
    observedMs: number;
    txHash: string;
    replaced: boolean;
    bandChecked: boolean;
    recordedAtMs: number;
  } | null;
  /** The archiver's copy: Supra's signed proof, and where it went on HCS. */
  archive: {
    price: string;
    decimals: number;
    observedMs: number;
    /** Supra's round for this pair, read out of the signed proof. */
    supraRound: string | null;
    proof: Hex;
    proofHash: string;
    topicId: string | null;
    sequence: number | null;
    mode: "full" | "hash" | null;
  } | null;
  /** Chainlink's feed for the same asset at the same second, read on Hedera at that block. */
  chainlink: { round: string; price: number; updatedMs: number; bps: number | null } | null;
}

export interface RoundProof {
  net: Network;
  asset: Asset;
  cadence: Cadence;
  pair: number;
  startMs: number;
  endMs: number;
  open: BoundaryProof;
  close: BoundaryProof;
  /** The round on chain, when anyone traded it. */
  round: {
    idx: number;
    status: "open" | "settled" | "voided";
    upWon: boolean | null;
    startPrice: string | null;
    endPrice: string | null;
    positionCount: number;
    finishedTx: string | null;
  } | null;
  contracts: { priceGate: Hex | null; roundBook: Hex | null };
}

/**
 * A round's proof: the opening and closing prices as PriceGate recorded them (traded rounds) and as the archiver
 * kept Supra's signed proof (every round), the Chainlink round beside each, and the round's settle transaction.
 */
export async function readRoundProof(
  net: Network,
  asset: Asset,
  cadence: Cadence,
  startMs: number,
): Promise<RoundProof> {
  const deployment = currentDeployment(net);
  const version = deployment?.version ?? null;
  const endMs = startMs + CADENCES[cadence] * 1000;
  const [evidence, roundRows] = await Promise.all([
    boundaryEvidence(db(), net, version, asset, [startMs, endMs]),
    version ? roundsStarting(db(), net, version, [startMs]) : Promise.resolve([]),
  ]);
  const r = roundRows.find((x) => x.asset === asset && x.cadence === cadence);
  const pair = SUPRA_PAIRS[asset];
  const boundary = async (boundaryMs: number): Promise<BoundaryProof> => {
    const chain = evidence.recorded.find((x) => x.boundaryMs === boundaryMs) ?? null;
    const archive = evidence.archived.find((x) => x.boundaryMs === boundaryMs) ?? null;
    const judged = chain ?? archive;
    const chainlink = judged
      ? await chainlinkAt(net, asset, judged.observedMs, Number(judged.price) / 10 ** judged.decimals).catch(
          () => null,
        )
      : null;
    return { boundaryMs, chain: chainView(chain), archive: archiveView(archive, pair), chainlink };
  };
  const [open, close] = await Promise.all([boundary(startMs), boundary(endMs)]);
  return {
    net,
    asset,
    cadence,
    pair,
    startMs,
    endMs,
    open,
    close,
    round: r
      ? {
          idx: r.idx,
          status: r.status,
          upWon: r.upWon,
          startPrice: r.startPrice?.toString() ?? null,
          endPrice: r.endPrice?.toString() ?? null,
          positionCount: r.positionCount,
          finishedTx: r.finishedTx,
        }
      : null,
    contracts: {
      priceGate: (deployment?.contracts.PriceGate.address as Hex | undefined) ?? null,
      roundBook: (deployment?.contracts.RoundBook.address as Hex | undefined) ?? null,
    },
  };
}

function chainView(row: BoundaryPriceRow | null): BoundaryProof["chain"] {
  if (!row) return null;
  return {
    price: row.price.toString(),
    decimals: row.decimals,
    observedMs: row.observedMs,
    txHash: row.txHash,
    replaced: row.replaced,
    bandChecked: row.bandChecked,
    recordedAtMs: row.recordedAtMs,
  };
}

function archiveView(row: BoundaryProofRow | null, pair: number): BoundaryProof["archive"] {
  if (!row) return null;
  const proof = bytesToHex(row.proof);
  let supraRound: string | null = null;
  try {
    const seen = decodeSupraProof(proof).find((o) => o.pair === pair && o.timestampMs === row.observedMs);
    supraRound = seen ? seen.round.toString() : null;
  } catch {
    // A proof that doesn't decode still shows; Verify says what's wrong with it.
  }
  return {
    price: row.price.toString(),
    decimals: row.decimals,
    observedMs: row.observedMs,
    supraRound,
    proof,
    proofHash: row.proofHash,
    topicId: row.hcsTopicId,
    sequence: row.hcsSequence,
    mode: row.hcsMode,
  };
}

const FEED_ABI = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() view returns (uint8)",
]);
const BlockPage = z.object({ blocks: z.array(z.object({ number: z.number() })) });
const CallResult = z.object({ result: z.string() });
/** Past answers never change: kept for the life of the server, a few hundred at most. */
const chainlinkCache = new Map<string, Promise<BoundaryProof["chainlink"]>>();
const CACHE_LIMIT = 500;

/**
 * Chainlink's answer as Hedera held it at a second: the block at that second from the mirror node, then
 * `latestRoundData` called at that block (the mirror node answers historical calls).
 */
function chainlinkAt(
  net: Network,
  asset: Asset,
  atMs: number,
  against: number,
): Promise<BoundaryProof["chainlink"]> {
  const key = `${net}:${asset}:${atMs}`;
  const hit = chainlinkCache.get(key);
  if (hit) return hit;
  const read = (async () => {
    const { mirrorUrl, chainlink } = NETWORK_CONFIG[net];
    const at = `${Math.floor(atMs / 1000)}.${String((atMs % 1000) * 1_000_000).padStart(9, "0")}`;
    const blocks = BlockPage.parse(
      await (
        await fetch(`${mirrorUrl}/api/v1/blocks?timestamp=lte:${at}&order=desc&limit=1`, {
          signal: AbortSignal.timeout(5_000),
        })
      ).json(),
    );
    const block = blocks.blocks[0]?.number;
    if (block === undefined) return null;
    const call = async (functionName: "latestRoundData" | "decimals") => {
      const response = await fetch(`${mirrorUrl}/api/v1/contracts/call`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          to: chainlink[asset],
          data: encodeFunctionData({ abi: FEED_ABI, functionName }),
          block: String(block),
          estimate: false,
        }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) throw new Error(`contracts/call ${response.status}`);
      return CallResult.parse(await response.json()).result as Hex;
    };
    const [roundData, decimalsData] = await Promise.all([call("latestRoundData"), call("decimals")]);
    const [roundId, answer, , updatedAt] = decodeFunctionResult({
      abi: FEED_ABI,
      functionName: "latestRoundData",
      data: roundData,
    });
    const decimals = decodeFunctionResult({ abi: FEED_ABI, functionName: "decimals", data: decimalsData });
    const price = Number(answer) / 10 ** decimals;
    return {
      // The round within its phase (the low 64 bits), the number Chainlink's own pages show.
      round: (roundId & ((1n << 64n) - 1n)).toString(),
      price,
      updatedMs: Number(updatedAt) * 1000,
      bps: price > 0 ? Math.round((Math.abs(against - price) / price) * 10_000) : null,
    };
  })();
  if (chainlinkCache.size >= CACHE_LIMIT) {
    const first = chainlinkCache.keys().next().value;
    if (first !== undefined) chainlinkCache.delete(first);
  }
  chainlinkCache.set(key, read);
  read.catch(() => chainlinkCache.delete(key));
  return read;
}
