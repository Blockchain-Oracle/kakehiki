/**
 * A live request after it lands, read from Hedera itself: its id from the `requestEnter` transaction's own logs, then
 * how it ended from RoundBook's logs that name it (the House fills within a second or two of the oracle's next
 * price; D37). Nothing here waits on Kakehiki's indexer, so the review's "Placed · filling" ends the moment Hedera has.
 */
import { NETWORK_CONFIG, type Network, roundBookAbi } from "@kakehiki/core";
import { decodeEventLog, type Hex, pad, toHex } from "viem";
import { requestCreatedAt, roundBook } from "./call-tx";

interface MirrorLog {
  address: string;
  data: Hex;
  topics: Hex[];
  timestamp?: string;
  transaction_hash?: string;
}

async function mirror<T>(network: Network, path: string): Promise<T | null> {
  const response = await fetch(`${NETWORK_CONFIG[network].mirrorUrl}/api/v1${path}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** `0.0.5@1796.123` (the SDK's form) → `0.0.5-1796-123` (the mirror node's); an EVM hash stays as it is. */
export function mirrorTxId(txId: string): string {
  if (txId.startsWith("0x")) return txId;
  const [payer, valid] = txId.split("@");
  const [seconds, nanos] = (valid ?? "").split(".");
  return `${payer}-${seconds}-${nanos}`;
}

function decode(log: MirrorLog) {
  try {
    return decodeEventLog({ abi: roundBookAbi, data: log.data, topics: log.topics as [Hex, ...Hex[]] });
  } catch {
    return null;
  }
}

/**
 * The second a request's fill window and its 20 s life count from: RoundBook's own stamp (Hedera's block start, up to
 * 2 s before the consensus time), or the consensus second if the contract can't be read. A page that counted from the
 * consensus second picked a proof the contract refused (6 Dec 16:31 UTC, "Your fill didn't go through").
 */
async function stampOf(
  network: Network,
  kind: "entry" | "sell",
  id: bigint,
  result: { timestamp: string; block_number?: number },
): Promise<number> {
  return (
    (await requestCreatedAt(network, kind, id, result.block_number)) ?? Math.floor(Number(result.timestamp))
  );
}

/** The request a `requestEnter` opened, read from the transaction's logs, and the second RoundBook stamped it with. */
export async function requestOf(
  network: Network,
  txId: string,
): Promise<{ id: bigint; createdS: number; price: number | null } | null> {
  const result = await mirror<{ logs: MirrorLog[]; timestamp: string; block_number?: number }>(
    network,
    `/contracts/results/${mirrorTxId(txId)}`,
  );
  if (!result) return null;
  for (const log of result.logs) {
    const event = decode(log);
    if (event?.eventName === "EntryRequested") {
      const args = event.args as { request: bigint; maxPrice: bigint };
      return {
        id: args.request,
        createdS: await stampOf(network, "entry", args.request, result),
        price: null,
      };
    }
  }
  return null;
}

export type RequestEnd =
  | {
      kind: "filled";
      /** Price per share at the fill, the payout if right, what it cost and any stake returned (D34). */
      price: number;
      payout: bigint;
      cost: bigint;
      refund: bigint;
      positionId: bigint;
      txHash: string | null;
    }
  | { kind: "not-filled"; price: number; diverged: boolean; txHash: string | null }
  | { kind: "expired"; txHash: string | null };

const WAD = 1e18;

/** How a request ended, from RoundBook's logs that name it; null while it's still waiting. */
export async function requestEnd(network: Network, id: bigint, createdS: number): Promise<RequestEnd | null> {
  const book = roundBook(network);
  if (!book) return null;
  const topic = pad(toHex(id), { size: 32 });
  const page = await mirror<{ logs: MirrorLog[] }>(
    network,
    `/contracts/${book.address}/results/logs?topic1=${topic}&timestamp=gte:${createdS - 5}&timestamp=lte:${createdS + 120}&order=asc&limit=25`,
  );
  for (const log of page?.logs ?? []) {
    const event = decode(log);
    const txHash = log.transaction_hash ?? null;
    if (event?.eventName === "EntryFilled") {
      const a = event.args as {
        position: bigint;
        price: bigint;
        payout: bigint;
        cost: bigint;
        refund: bigint;
      };
      return {
        kind: "filled",
        price: Number(a.price) / WAD,
        payout: a.payout,
        cost: a.cost,
        refund: a.refund,
        positionId: a.position,
        txHash,
      };
    }
    if (event?.eventName === "NotFilled" && !(event.args as { sell: boolean }).sell) {
      const a = event.args as { reason: number; price: bigint };
      return { kind: "not-filled", price: Number(a.price) / WAD, diverged: a.reason === 1, txHash };
    }
    if (event?.eventName === "RequestExpired" && !(event.args as { sell: boolean }).sell) {
      return { kind: "expired", txHash };
    }
  }
  return null;
}

/** The sell-back a `requestSellBack` opened, and the second RoundBook stamped it with. */
export async function sellRequestOf(
  network: Network,
  txId: string,
): Promise<{ id: bigint; createdS: number } | null> {
  const result = await mirror<{ logs: MirrorLog[]; timestamp: string; block_number?: number }>(
    network,
    `/contracts/results/${mirrorTxId(txId)}`,
  );
  if (!result) return null;
  for (const log of result.logs) {
    const event = decode(log);
    if (event?.eventName === "SellBackRequested") {
      const id = (event.args as { request: bigint }).request;
      return { id, createdS: await stampOf(network, "sell", id, result) };
    }
  }
  return null;
}

export type SellEnd =
  | { kind: "sold"; price: number; proceeds: bigint; txHash: string | null }
  /** Under the minimum (the price fell more than 2¢ first) or a Chainlink divergence: the position stays open. */
  | { kind: "not-sold"; price: number; diverged: boolean; txHash: string | null }
  | { kind: "expired"; txHash: string | null };

/** How a sell-back ended, from RoundBook's logs that name it; null while it's still waiting. */
export async function sellEnd(network: Network, id: bigint, createdS: number): Promise<SellEnd | null> {
  const book = roundBook(network);
  if (!book) return null;
  const topic = pad(toHex(id), { size: 32 });
  const page = await mirror<{ logs: MirrorLog[] }>(
    network,
    `/contracts/${book.address}/results/logs?topic1=${topic}&timestamp=gte:${createdS - 5}&timestamp=lte:${createdS + 120}&order=asc&limit=25`,
  );
  for (const log of page?.logs ?? []) {
    const event = decode(log);
    const txHash = log.transaction_hash ?? null;
    if (event?.eventName === "SoldBack") {
      const a = event.args as { price: bigint; proceeds: bigint };
      return { kind: "sold", price: Number(a.price) / WAD, proceeds: a.proceeds, txHash };
    }
    if (event?.eventName === "NotFilled" && (event.args as { sell: boolean }).sell) {
      const a = event.args as { reason: number; price: bigint };
      return { kind: "not-sold", price: Number(a.price) / WAD, diverged: a.reason === 1, txHash };
    }
    if (event?.eventName === "RequestExpired" && (event.args as { sell: boolean }).sell) {
      return { kind: "expired", txHash };
    }
  }
  return null;
}

/** The position a next-lane `enter` opened: its payout and price, from the transaction's logs. */
export async function enteredOf(
  network: Network,
  txId: string,
): Promise<{ positionId: bigint; payout: bigint; price: number } | null> {
  const result = await mirror<{ logs: MirrorLog[] }>(network, `/contracts/results/${mirrorTxId(txId)}`);
  for (const log of result?.logs ?? []) {
    const event = decode(log);
    if (event?.eventName === "Entered") {
      const a = event.args as { position: bigint; payout: bigint; price: bigint };
      return { positionId: a.position, payout: a.payout, price: Number(a.price) / WAD };
    }
  }
  return null;
}

/** Mirror records trail consensus by a few seconds: ask a few times before taking "not there". */
export async function untilFound<T>(read: () => Promise<T | null>): Promise<T | null> {
  await new Promise((resolve) => setTimeout(resolve, 2_000));
  for (let i = 0; i < 8; i += 1) {
    const value = await read().catch(() => null);
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
  return null;
}

/** A failed call's revert data, from the mirror node's record of it. */
export async function revertOf(net: Network, txId: string) {
  const record = await untilFound(async () => {
    const response = await fetch(
      `${NETWORK_CONFIG[net].mirrorUrl}/api/v1/contracts/results/${mirrorTxId(txId)}`,
      { headers: { accept: "application/json" } },
    );
    return response.ok ? ((await response.json()) as { error_message?: string | null }) : null;
  });
  const data = record?.error_message;
  return data && /^0x[0-9a-fA-F]{8,}$/.test(data) ? (data as `0x${string}`) : null;
}
