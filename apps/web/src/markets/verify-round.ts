import { NETWORK_CONFIG, type Network, priceGateAbi, roundBookAbi } from "@kakehiki/core";
import { decodeSupraProof } from "@kakehiki/hedera/supra";
import { decodeEventLog, type Hex, keccak256 } from "viem";
import { PROOF } from "@/copy/web";
import type { BoundaryProof, RoundProof } from "@/server/proof";

/** One thing Verify checked: what, whether Hedera agrees, and what differs when it doesn't. */
export interface Check {
  label: string;
  ok: boolean;
  detail: string | null;
}

interface TopicMessage {
  message: string;
  sequence_number: number;
  consensus_timestamp: string;
  chunk_info: {
    initial_transaction_id: { account_id: string; transaction_valid_start: string; nonce: number };
    number: number;
    total: number;
  } | null;
}

interface ContractResult {
  logs: { address: string; data: Hex; topics: Hex[] }[];
}

export async function mirror<T>(net: Network, path: string): Promise<T> {
  const response = await fetch(`${NETWORK_CONFIG[net].mirrorUrl}/api/v1${path}`, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

const fromBase64 = (b64: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

/** An HCS message as it was sent: its chunks joined in order (a long message lands as several sequence numbers). */
export async function topicMessage(net: Network, topicId: string, sequence: number): Promise<string> {
  const first = await mirror<TopicMessage>(net, `/topics/${topicId}/messages/${sequence}`);
  const info = first.chunk_info;
  if (!info || info.total <= 1) return fromBase64(first.message);
  const page = await mirror<{ messages: TopicMessage[] }>(
    net,
    `/topics/${topicId}/messages?sequencenumber=gte:${sequence}&order=asc&limit=${Math.min(100, info.total * 4)}`,
  );
  const same = (m: TopicMessage) =>
    m.chunk_info?.initial_transaction_id.transaction_valid_start ===
      info.initial_transaction_id.transaction_valid_start &&
    m.chunk_info?.initial_transaction_id.account_id === info.initial_transaction_id.account_id;
  const chunks = page.messages
    .filter(same)
    .sort((a, b) => (a.chunk_info?.number ?? 0) - (b.chunk_info?.number ?? 0));
  if (chunks.length !== info.total) throw new Error(`${chunks.length} of ${info.total} chunks found`);
  return chunks.map((c) => fromBase64(c.message)).join("");
}

interface ArchivedMessage {
  kind: string;
  boundaryS: number;
  mode: "full" | "hash";
  observations: {
    asset: string;
    pair: number;
    observedMs: number;
    price: string;
    decimals: number;
    proof: number;
  }[];
  proofs?: Hex[];
  proofHashes?: Hex[];
}

const sameRaw = (a: string | bigint, b: string | bigint) => BigInt(a) === BigInt(b);
const dollars = (price: string | bigint, decimals: number) => Number(price) / 10 ** decimals;

/**
 * Runs a round's proof against Hedera in the browser, nothing trusted from Kakehiki's server but the pointers:
 * each price is read out of Supra's signed proof, the archived HCS message is read from the mirror node and must carry
 * that proof (or its hash) and price, PriceGate's PriceRecorded event must carry the same price and second, the settle
 * transaction's RoundSettled must carry both prices and the result, and the result must follow from them.
 */
export async function verifyRound(proof: RoundProof): Promise<Check[]> {
  const checks: Check[] = [];
  const side = async (which: string, b: BoundaryProof) => {
    if (b.archive) checks.push(signedCheck(which, b, proof.pair));
    if (b.archive?.topicId && b.archive.sequence !== null) {
      checks.push(await hcsCheck(which, b, proof).catch((e) => failed(PROOF.checks.hcs(which), e)));
    }
    if (b.chain)
      checks.push(await chainCheck(which, b, proof).catch((e) => failed(PROOF.checks.chain(which), e)));
  };
  await side(PROOF.open, proof.open);
  await side(PROOF.close, proof.close);
  if (proof.round?.finishedTx) {
    checks.push(await settleCheck(proof).catch((e) => failed(PROOF.checks.settled, e)));
  }
  const open = judged(proof.open);
  const close = judged(proof.close);
  if (open && close && proof.round?.status !== "voided") {
    const upWon =
      BigInt(close.price) * 10n ** BigInt(open.decimals) >=
      BigInt(open.price) * 10n ** BigInt(close.decimals);
    const claimed = proof.round?.status === "settled" ? proof.round.upWon : upWon;
    checks.push({
      label: PROOF.checks.result,
      ok: claimed === upWon,
      detail: claimed === upWon ? null : PROOF.differs,
    });
  }
  return checks;
}

/** The price a round is judged on: PriceGate's when it recorded one, else the archived signed price. */
export function judged(b: BoundaryProof): { price: string; decimals: number; observedMs: number } | null {
  return b.chain ?? b.archive ?? null;
}

function failed(label: string, error: unknown): Check {
  return { label, ok: false, detail: error instanceof Error ? error.message : String(error) };
}

function signedCheck(which: string, b: BoundaryProof, pair: number): Check {
  const label = PROOF.checks.signed(which);
  const a = b.archive;
  if (!a) return { label, ok: false, detail: PROOF.missing };
  try {
    const seen = decodeSupraProof(a.proof).find((o) => o.pair === pair && o.timestampMs === a.observedMs);
    if (!seen) return { label, ok: false, detail: PROOF.notInProof };
    const ok = sameRaw(seen.price, a.price) && seen.decimals === a.decimals;
    return {
      label,
      ok,
      detail: ok
        ? null
        : PROOF.priceDiffers(dollars(seen.price, seen.decimals), dollars(a.price, a.decimals)),
    };
  } catch (error) {
    return failed(label, error);
  }
}

async function hcsCheck(which: string, b: BoundaryProof, proof: RoundProof): Promise<Check> {
  const label = PROOF.checks.hcs(which);
  const a = b.archive;
  if (!a?.topicId || a.sequence === null) return { label, ok: false, detail: PROOF.missing };
  const message = JSON.parse(await topicMessage(proof.net, a.topicId, a.sequence)) as ArchivedMessage;
  const seen = message.observations.find((o) => o.asset === proof.asset);
  if (message.kind !== "kakehiki.boundary" || message.boundaryS * 1000 !== b.boundaryMs || !seen) {
    return { label, ok: false, detail: PROOF.wrongMessage };
  }
  const priceOk = sameRaw(seen.price, a.price) && seen.observedMs === a.observedMs;
  const proofOk =
    message.mode === "full"
      ? message.proofs?.[seen.proof]?.toLowerCase() === a.proof.toLowerCase()
      : message.proofHashes?.[seen.proof]?.toLowerCase() === keccak256(a.proof).toLowerCase();
  if (!priceOk) {
    return {
      label,
      ok: false,
      detail: PROOF.priceDiffers(dollars(seen.price, seen.decimals), dollars(a.price, a.decimals)),
    };
  }
  return { label, ok: proofOk, detail: proofOk ? null : PROOF.proofDiffers };
}

async function chainCheck(which: string, b: BoundaryProof, proof: RoundProof): Promise<Check> {
  const label = PROOF.checks.chain(which);
  const c = b.chain;
  if (!c) return { label, ok: false, detail: PROOF.missing };
  const result = await mirror<ContractResult>(proof.net, `/contracts/results/${c.txHash}`);
  const gate = proof.contracts.priceGate?.toLowerCase();
  for (const log of result.logs) {
    if (gate && log.address.toLowerCase() !== gate) continue;
    try {
      const event = decodeEventLog({
        abi: priceGateAbi,
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]],
      });
      if (event.eventName !== "PriceRecorded") continue;
      const args = event.args as { pair: number; boundaryTs: bigint; price: bigint; observedMs: bigint };
      if (args.pair !== proof.pair || Number(args.boundaryTs) * 1000 !== b.boundaryMs) continue;
      const ok = sameRaw(args.price, c.price) && Number(args.observedMs) === c.observedMs;
      return {
        label,
        ok,
        detail: ok ? null : PROOF.priceDiffers(dollars(args.price, c.decimals), dollars(c.price, c.decimals)),
      };
    } catch {
      // Not one of PriceGate's events.
    }
  }
  return { label, ok: false, detail: PROOF.noEvent };
}

async function settleCheck(proof: RoundProof): Promise<Check> {
  const r = proof.round;
  const label = r?.status === "voided" ? PROOF.checks.voided : PROOF.checks.settled;
  if (!r?.finishedTx) return { label, ok: false, detail: PROOF.missing };
  const result = await mirror<ContractResult>(proof.net, `/contracts/results/${r.finishedTx}`);
  const book = proof.contracts.roundBook?.toLowerCase();
  for (const log of result.logs) {
    if (book && log.address.toLowerCase() !== book) continue;
    try {
      const event = decodeEventLog({
        abi: roundBookAbi,
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]],
      });
      if (event.eventName === "RoundVoided") {
        const args = event.args as { round: number };
        if (args.round === r.idx) return { label, ok: r.status === "voided", detail: null };
      }
      if (event.eventName !== "RoundSettled") continue;
      const args = event.args as { round: number; upWon: boolean; startPrice: bigint; endPrice: bigint };
      if (args.round !== r.idx) continue;
      const open = proof.open.chain;
      const close = proof.close.chain;
      const ok =
        args.upWon === r.upWon &&
        (!open || sameRaw(args.startPrice, open.price)) &&
        (!close || sameRaw(args.endPrice, close.price));
      return { label, ok, detail: ok ? null : PROOF.differs };
    } catch {
      // Not one of RoundBook's events.
    }
  }
  return { label, ok: false, detail: PROOF.noEvent };
}
