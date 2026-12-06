import { currentDeployment, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import { latestPrices, readFunderStatus, readMarketStatus, schema } from "@kakehiki/db";
import { and, desc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { seriesHref } from "@/markets/model";
import { hashscanRecord } from "@/wallet/sign";
import { MCP_URL } from "./api-v1";
import { db } from "./db";

/**
 * The Status page (S10 row 4, D62's Decision 3): each service's last sign of life, read from a row it already writes,
 * judged against that service's own rhythm. Nothing here pings the worker: Status shows the same truth the product
 * runs on, so a stopped service turns amber, then red, on its own.
 */
export type ServiceState = "ok" | "slow" | "down" | "off" | "unknown";
export type ServiceId =
  | "prices"
  | "house"
  | "settlement"
  | "archive"
  | "agents"
  | "funder"
  | "push"
  | "api"
  | "mcp";

export interface ServiceStatus {
  id: ServiceId;
  state: ServiceState;
  /** Its newest sign of life (a stored price, a status write, a settled round…), when there is one. */
  lastMs: number | null;
  /** Where that sign of life can be seen: the proof on HashScan, the series the round was in. */
  lastHref: string | null;
  /** Numbers the line under it needs: ages, counts, a version. */
  facts: Record<string, string | number | null>;
}

export interface StatusReport {
  net: Network;
  /** False until the network has a market deployed: its market services say Not running. */
  live: boolean;
  atMs: number;
  services: ServiceStatus[];
}

/** Each service's rhythm: amber after `slow`, red after `down` (ms since its last sign of life). */
export const RHYTHM = {
  // The ticket's own stale line: a price older than 5 s is shown as old, past 8 s calls stop (model.ts).
  prices: { slow: 5_000, down: 8_000 },
  // The worker writes market status every 5 s.
  house: { slow: 15_000, down: 60_000 },
  // A round is final 30 s after its end; settling it takes a transaction or two.
  settlementGrace: 90_000,
  settlementDown: 5 * 60_000,
  // Each live agent is woken every 60 s.
  agents: { slow: 3 * 60_000, down: 10 * 60_000 },
  // The funder writes its stock every second.
  funder: { slow: 60_000, down: 120_000 },
  // Boundaries come every 5 minutes; the archiver keeps each within seconds of it.
  boundaryMs: 5 * 60_000,
  archiveGrace: 30_000,
} as const;

const READ_MS = 2_500;

function byAge(ageMs: number, rhythm: { slow: number; down: number }): ServiceState {
  return ageMs > rhythm.down ? "down" : ageMs > rhythm.slow ? "slow" : "ok";
}

/** The worse of a service's own state and its worker's: a stopped worker can't settle, wake agents or send. */
function withWorker(own: ServiceState, worker: ServiceState): ServiceState {
  const rank: Partial<Record<ServiceState, number>> = { ok: 0, slow: 1, down: 2 };
  const a = rank[own];
  const b = rank[worker];
  if (a === undefined || b === undefined) return own;
  return b > a ? worker : own;
}

async function bounded<T>(read: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("status read timed out")), READ_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function mcpHealth(): Promise<{ ok: boolean; version: string | null; ms: number }> {
  const started = Date.now();
  try {
    const res = await fetch(new URL("/health", MCP_URL), {
      signal: AbortSignal.timeout(READ_MS),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; version?: string };
    return { ok: res.ok && body.ok === true, version: body.version ?? null, ms: Date.now() - started };
  } catch {
    return { ok: false, version: null, ms: Date.now() - started };
  }
}

/** A read that failed or ran out of time: its service says Unknown, the rest still answer. */
const FAILED = Symbol("failed");
type Read<T> = T | typeof FAILED;

async function part<T>(name: string, read: () => Promise<T>): Promise<Read<T>> {
  try {
    return await bounded(read());
  } catch (error) {
    console.error(`status: ${name} read failed`, error);
    return FAILED;
  }
}

const ok = <T>(read: Read<T>): read is T => read !== FAILED;

/** A page read slower than this makes App and API Slow. */
const API_SLOW_MS = 1_500;

/**
 * Every service on a network, as of now. Each one reads on its own, so a table that can't be read makes only its
 * service Unknown (never green), and the rest still answer.
 */
export async function readStatus(net: Network, nowMs = Date.now()): Promise<StatusReport> {
  const version = currentDeployment(net)?.version ?? null;
  const live = version !== null;
  const hashscan = NETWORK_CONFIG[net].hashscanUrl;
  const database = (() => {
    try {
      return db();
    } catch (error) {
      console.error("status: no database", error);
      return null;
    }
  })();
  const query = <T>(name: string, read: (d: NonNullable<typeof database>) => Promise<T>) =>
    database ? part(name, () => read(database)) : Promise.resolve(FAILED);

  const started = Date.now();
  const other: Network = net === "testnet" ? "mainnet" : "testnet";
  const [prices, otherPrices, market, funder, overdue, settled, archive, agents, push, mcp] =
    await Promise.all([
      query("prices", (d) => latestPrices(d, net)),
      // The worker reads prices on both networks: the Prices row says how fresh the other one is too.
      query("other prices", (d) => latestPrices(d, other)),
      query("market", (d) => readMarketStatus(d, net)),
      query("funder", (d) => readFunderStatus(d, net)),
      query("overdue", (d) =>
        version
          ? d
              .select({
                n: sql<number>`count(*)::int`,
                oldest: sql<number | null>`min(${schema.rounds.endMs})`,
              })
              .from(schema.rounds)
              .where(
                and(
                  eq(schema.rounds.net, net),
                  eq(schema.rounds.version, version),
                  eq(schema.rounds.status, "open"),
                  lt(schema.rounds.endMs, nowMs - RHYTHM.settlementGrace),
                ),
              )
          : Promise.resolve([{ n: 0, oldest: null }]),
      ),
      // The newest round paid, with its series so the row can open it.
      query("settled", (d) =>
        version
          ? d
              .select({
                asset: schema.rounds.asset,
                cadence: schema.rounds.cadence,
                finishedAtMs: schema.rounds.finishedAtMs,
              })
              .from(schema.rounds)
              .where(
                and(
                  eq(schema.rounds.net, net),
                  eq(schema.rounds.version, version),
                  isNotNull(schema.rounds.finishedAtMs),
                ),
              )
              .orderBy(desc(schema.rounds.finishedAtMs))
              .limit(1)
          : Promise.resolve([]),
      ),
      // The newest boundary kept, preferring a row whose proof already reached its HCS topic (it can be opened).
      query("archive", (d) =>
        d
          .select({
            boundaryMs: schema.boundaryProofs.boundaryMs,
            topicId: schema.boundaryProofs.hcsTopicId,
            sequence: schema.boundaryProofs.hcsSequence,
          })
          .from(schema.boundaryProofs)
          .where(eq(schema.boundaryProofs.net, net))
          .orderBy(
            desc(schema.boundaryProofs.boundaryMs),
            sql`${schema.boundaryProofs.hcsSequence} desc nulls last`,
          )
          .limit(1),
      ),
      query("agents", (d) =>
        d
          .select({
            live: sql<number>`count(*) filter (where ${schema.agents.state} = 'active')::int`,
            last: sql<number | null>`max((${schema.agents.settings}->>'lastCheckMs')::bigint)`,
          })
          .from(schema.agents)
          .where(and(eq(schema.agents.net, net), isNull(schema.agents.deletedAt))),
      ),
      query("push", (d) =>
        d
          .select({ last: sql<Date | null>`max(${schema.pushSent.sentAt})` })
          .from(schema.pushSent)
          .where(eq(schema.pushSent.net, net)),
      ),
      mcpHealth(),
    ]);
  const readMs = Date.now() - started;
  const unknown = (id: ServiceId): ServiceStatus => ({
    id,
    state: "unknown",
    lastMs: null,
    lastHref: null,
    facts: {},
  });
  const services: ServiceStatus[] = [];

  // Prices: the stalest asset's newest second decides. The other network's age is coloured by the same rhythm.
  if (!ok(prices)) services.push(unknown("prices"));
  else {
    const stalest = prices.length > 0 ? Math.min(...prices.map((p) => p.ms)) : null;
    const otherMs =
      ok(otherPrices) && otherPrices.length > 0 ? Math.min(...otherPrices.map((p) => p.ms)) : null;
    services.push({
      id: "prices",
      state: stalest === null ? (live ? "down" : "off") : byAge(nowMs - stalest, RHYTHM.prices),
      lastMs: stalest,
      lastHref: null,
      facts: {
        assets: prices.length,
        otherNet: other,
        otherMs,
        otherState: otherMs === null ? null : byAge(nowMs - otherMs, RHYTHM.prices),
      },
    });
  }

  // The House's worker: market status, every 5 s. It also runs settlement, agents and push, so they follow it.
  let houseState: ServiceState = "unknown";
  let houseMs: number | null = null;
  if (!ok(market)) services.push(unknown("house"));
  else {
    houseMs = market?.updatedAtMs ?? null;
    houseState = !live || houseMs === null ? "off" : byAge(nowMs - houseMs, RHYTHM.house);
    services.push({ id: "house", state: houseState, lastMs: houseMs, lastHref: null, facts: {} });
  }
  const workerStopped = houseState === "slow" || houseState === "down";
  const workerFacts: ServiceStatus["facts"] = workerStopped ? { workerMs: houseMs } : {};

  // Settlement: rounds past their end and grace, still open; and a stopped worker can't pay any.
  if (!ok(overdue) || !ok(settled)) services.push(unknown("settlement"));
  else {
    const n = overdue[0]?.n ?? 0;
    const oldest = overdue[0]?.oldest ?? null;
    const newest = settled[0];
    const own: ServiceState = !live
      ? "off"
      : n === 0
        ? "ok"
        : oldest !== null && nowMs - Number(oldest) > RHYTHM.settlementDown
          ? "down"
          : "slow";
    services.push({
      id: "settlement",
      state: withWorker(own, houseState),
      lastMs: newest?.finishedAtMs ? Number(newest.finishedAtMs) : null,
      lastHref: newest ? seriesHref(newest.asset, newest.cadence) : null,
      facts: { overdue: n, ...workerFacts },
    });
  }

  // The archiver: has it kept the latest boundary (with a little grace) or the one before?
  if (!ok(archive)) services.push(unknown("archive"));
  else {
    const row = archive[0];
    const archived = row ? Number(row.boundaryMs) : null;
    const expected = Math.floor((nowMs - RHYTHM.archiveGrace) / RHYTHM.boundaryMs) * RHYTHM.boundaryMs;
    services.push({
      id: "archive",
      state:
        archived === null
          ? "off"
          : archived >= expected
            ? "ok"
            : archived >= expected - RHYTHM.boundaryMs
              ? "slow"
              : "down",
      lastMs: archived,
      lastHref:
        row?.topicId && row.sequence !== null
          ? hashscanRecord(net, row.topicId, row.sequence)
          : row?.topicId
            ? `${hashscan}/topic/${row.topicId}`
            : null,
      facts: {},
    });
  }

  // Agents: the newest check of any live agent, inside the worker's own heartbeat. None live is not a fault.
  if (!ok(agents)) services.push(unknown("agents"));
  else {
    const liveAgents = agents[0]?.live ?? 0;
    const lastCheck = agents[0]?.last ? Number(agents[0].last) : null;
    const own: ServiceState = !live
      ? "off"
      : liveAgents === 0
        ? "ok"
        : lastCheck === null
          ? "down"
          : byAge(nowMs - lastCheck, RHYTHM.agents);
    services.push({
      id: "agents",
      state: withWorker(own, houseState),
      lastMs: liveAgents > 0 ? lastCheck : null,
      lastHref: null,
      facts: { live: liveAgents, ...workerFacts },
    });
  }

  // The test funder: off without its key (no row), red when its stock can't cover a grant.
  if (!ok(funder)) services.push(unknown("funder"));
  else {
    const funderMs = funder?.updatedAt.getTime() ?? null;
    services.push({
      id: "funder",
      state:
        !funder || funderMs === null
          ? "off"
          : funder.grantsLeft <= 0
            ? "down"
            : byAge(nowMs - funderMs, RHYTHM.funder),
      lastMs: funderMs,
      lastHref: null,
      // Test accounts exist on Testnet only (D6): elsewhere the row says so rather than "no stock".
      facts: { grantsLeft: funder?.grantsLeft ?? null, ...(net === "testnet" ? {} : { why: "testnetOnly" }) },
    });
  }

  // Push runs inside the House's worker: it is as alive as that worker, and off without its keys.
  if (!process.env.VAPID_PUBLIC_KEY)
    services.push({ id: "push", state: "off", lastMs: null, lastHref: null, facts: {} });
  else if (!ok(push) || houseState === "unknown") services.push(unknown("push"));
  else {
    const pushed = push[0]?.last ? new Date(push[0].last).getTime() : null;
    services.push({
      id: "push",
      state: houseState,
      lastMs: pushed,
      lastHref: null,
      // Off because this network isn't open, not because the site has no keys.
      facts: houseState === "off" ? { why: "offNetwork" } : workerFacts,
    });
  }

  // This site: down when it can't read its database at all, slow when the reads drag.
  const reads = [prices, market, funder, overdue, settled, archive, agents, push];
  const allFailed = reads.every((r) => r === FAILED);
  services.push({
    id: "api",
    state: allFailed ? "down" : readMs > API_SLOW_MS ? "slow" : "ok",
    lastMs: nowMs,
    lastHref: null,
    facts: { readMs: allFailed ? null : readMs },
  });

  services.push({
    id: "mcp",
    state: mcp.ok ? "ok" : "down",
    lastMs: mcp.ok ? nowMs : null,
    lastHref: null,
    facts: { version: mcp.version, ms: mcp.ms },
  });
  return { net, live, atMs: nowMs, services };
}
