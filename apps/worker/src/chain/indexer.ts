import { agentPolicyAbi, houseVaultAbi, NETWORK_CONFIG, priceGateAbi, roundBookAbi } from "@kakehiki/core";
import { type ChainNotice, type Db, notifyChain, schema } from "@kakehiki/db";
import { and, eq } from "drizzle-orm";
import { type Abi, decodeEventLog, type Hex } from "viem";
import { z } from "zod";
import type { Market } from "../market";
import { type DecodedLog, project } from "./project";

const PAGE = 100;
const POLL_MS = 1_000;
const BACKOFF_MS = 5_000;

const CONTRACT_ABIS = {
  RoundBook: roundBookAbi,
  PriceGate: priceGateAbi,
  HouseVault: houseVaultAbi,
  AgentPolicy: agentPolicyAbi,
} as const satisfies Record<string, Abi>;
export type ContractName = keyof typeof CONTRACT_ABIS;

const logsPage = z.object({
  logs: z.array(
    z.object({
      contract_id: z.string(),
      data: z.string(),
      index: z.number().int(),
      topics: z.array(z.string()),
      block_number: z.number().int(),
      timestamp: z.string(),
      transaction_hash: z.string(),
    }),
  ),
  links: z.object({ next: z.string().nullable() }),
});

export interface IndexerHealth {
  /** Consensus time of the newest log read, per contract. */
  lastLogAtMs: Partial<Record<ContractName, number>>;
  lastPollAtMs: number;
  lastError: { atMs: number; message: string } | null;
}

/**
 * Reads every log of the market's contracts from the mirror node, in consensus order per contract, and writes
 * each one to `contract_events` with its projection (rounds, positions, requests, prices) and the cursor in one
 * database transaction: a crash mid-page replays that page, and every write is idempotent.
 */
export function startIndexer(
  db: Db,
  market: Market,
  onIndexed?: () => void,
): { stop: () => void; health: IndexerHealth } {
  const health: IndexerHealth = { lastLogAtMs: {}, lastPollAtMs: 0, lastError: null };
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const pollOnce = async (): Promise<boolean> => {
    let wrote = false;
    for (const name of Object.keys(CONTRACT_ABIS) as ContractName[]) {
      wrote = (await indexContract(db, market, name, health)) || wrote;
    }
    health.lastPollAtMs = Date.now();
    return wrote;
  };

  const loop = async () => {
    if (stopped) return;
    let delay = POLL_MS;
    try {
      if (await pollOnce()) onIndexed?.();
      health.lastError = null;
    } catch (error) {
      health.lastError = {
        atMs: Date.now(),
        message: error instanceof Error ? error.message : String(error),
      };
      console.error(`[indexer:${market.network}]`, health.lastError.message);
      delay = BACKOFF_MS;
    }
    if (!stopped) timer = setTimeout(loop, delay);
  };
  void loop();

  return {
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
    health,
  };
}

/** Reads one contract's new logs, a page at a time, until caught up. Returns whether anything was written. */
async function indexContract(
  db: Db,
  market: Market,
  name: ContractName,
  health: IndexerHealth,
): Promise<boolean> {
  const source = `${market.version}:${name}`;
  const { id } = market.contracts[name];
  const abi = CONTRACT_ABIS[name];
  let wrote = false;

  for (;;) {
    const [cursor] = await db
      .select()
      .from(schema.indexerCursors)
      .where(and(eq(schema.indexerCursors.net, market.network), eq(schema.indexerCursors.source, source)));
    const from = cursor
      ? `timestamp=gte:${cursor.consensusTs}&index=gt:${cursor.logIndex}`
      : `timestamp=gte:${market.startTimestamp}`;
    const url = `${NETWORK_CONFIG[market.network].mirrorUrl}/api/v1/contracts/${id}/results/logs?order=asc&limit=${PAGE}&${from}`;
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`mirror logs for ${name}: HTTP ${response.status}`);
    const page = logsPage.parse(await response.json());
    if (page.logs.length === 0) return wrote;

    await db.transaction(async (tx) => {
      const notice: ChainNotice = { net: market.network, events: [], rounds: [], accounts: [] };
      for (const log of page.logs) {
        const decoded = decode(abi, log.data as Hex, log.topics as Hex[]);
        const event: DecodedLog = {
          contract: name,
          name: decoded?.eventName ?? "Unknown",
          args: decoded?.args ?? {},
          consensusTs: log.timestamp,
          atMs: consensusToMs(log.timestamp),
          logIndex: log.index,
          txHash: log.transaction_hash.toLowerCase(),
          block: log.block_number,
        };
        const inserted = await tx
          .insert(schema.contractEvents)
          .values({
            net: market.network,
            version: market.version,
            contract: name,
            consensusTs: event.consensusTs,
            atMs: event.atMs,
            logIndex: event.logIndex,
            txHash: event.txHash,
            block: event.block,
            name: event.name,
            args: toJson(event.args),
          })
          .onConflictDoNothing()
          .returning({ name: schema.contractEvents.name });
        // A log already written was projected with it: projecting again would double counts.
        if (inserted.length > 0 && decoded) {
          await project(tx, market, event);
          notice.events.push(event.name);
          if (event.args.round !== undefined) notice.rounds.push(String(event.args.round));
          if (typeof event.args.owner === "string") notice.accounts.push(event.args.owner.toLowerCase());
        }
      }
      // Open pages refresh rounds and positions once this page of events is committed.
      if (notice.events.length > 0) await notifyChain(tx, notice);
      const last = page.logs.at(-1);
      if (last) {
        await tx
          .insert(schema.indexerCursors)
          .values({ net: market.network, source, consensusTs: last.timestamp, logIndex: last.index })
          .onConflictDoUpdate({
            target: [schema.indexerCursors.net, schema.indexerCursors.source],
            set: { consensusTs: last.timestamp, logIndex: last.index },
          });
        health.lastLogAtMs[name] = consensusToMs(last.timestamp);
      }
    });
    wrote = true;
    if (page.logs.length < PAGE) return wrote;
  }
}

function decode(abi: Abi, data: Hex, topics: Hex[]) {
  try {
    const [first, ...rest] = topics;
    if (!first) return null;
    const decoded = decodeEventLog({ abi, data, topics: [first, ...rest] }) as {
      eventName?: string;
      args?: Record<string, unknown>;
    };
    if (!decoded.eventName) return null;
    return { eventName: decoded.eventName, args: decoded.args ?? {} };
  } catch {
    return null;
  }
}

/** `seconds.nanoseconds` to milliseconds. */
export function consensusToMs(timestamp: string): number {
  const [seconds = "0", nanos = "0"] = timestamp.split(".");
  return Number(seconds) * 1000 + Math.floor(Number(nanos.padEnd(9, "0")) / 1e6);
}

/** Event arguments as JSON: integers as decimal strings, addresses lower case. */
function toJson(args: Record<string, unknown>): Record<string, unknown> {
  const convert = (value: unknown): unknown => {
    if (typeof value === "bigint") return value.toString();
    if (typeof value === "string" && /^0x[0-9a-fA-F]{40}$/.test(value)) return value.toLowerCase();
    if (Array.isArray(value)) return value.map(convert);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convert(v)]));
    }
    return value;
  };
  return convert(args) as Record<string, unknown>;
}
