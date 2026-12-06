/**
 * Reads DcaScheduler and OrderVault (the DeFi jobs) as the worker and the web app both need them: a plan by its agent
 * and owner, the vault's open orders, an owner's grant to an agent, and the two prices the contracts guard on.
 */
import { dcaSchedulerAbi, JOBS, type JobsDeployment, type Network, orderVaultAbi } from "@kakehiki/core";
import { decodeEventLog, type Hex, hexToString, pad, toHex } from "viem";
import { z } from "zod";
import { publicClient } from "./evm";
import { mirrorGet } from "./mirror";

const USDC = 1e6;
const TINYBARS = 1e8;
const E8 = 1e8;

export interface ChainPlan {
  owner: Hex;
  base: bigint;
  period: number;
  active: boolean;
  agent: Hex;
  nextDue: bigint;
  minMulBps: number;
  maxMulBps: number;
  nextSchedule: Hex;
  budgetLeft: bigint;
  buys: number;
  spent: bigint;
  backstopGas: bigint;
  gasDeposit: bigint;
}

/** A plan in dollars and seconds, as the app shows it. */
export interface DcaPlanSnapshot {
  planId: number;
  active: boolean;
  baseUsd: number;
  minMul: number;
  maxMul: number;
  periodS: number;
  nextDueS: number;
  budgetLeftUsd: number;
  spentUsd: number;
  buys: number;
  gasDepositHbar: number;
  /** HBAR one backstop run reserves at the contract's reserve gas price. */
  reserveHbar: number;
  backstop: Hex;
}

export interface ChainOrder {
  owner: Hex;
  buyHbar: boolean;
  status: number;
  limitE8: bigint;
  placedBy: Hex;
  placedAt: bigint;
  expiresAt: bigint;
  amountIn: bigint;
  filledIn: bigint;
  gotOut: bigint;
}

export type OrderStatus = "none" | "open" | "filled" | "cancelled";

/** An order in dollars per HBAR; a buy's amounts are USDC in and HBAR out, a sell's the other way. */
export interface OrderSnapshot {
  id: number;
  side: "buy" | "sell";
  owner: Hex;
  limit: number;
  amountIn: number;
  filledIn: number;
  gotOut: number;
  status: OrderStatus;
  placedBy: Hex;
  placedAtMs: number;
  expiresAtMs: number | null;
  venue: "order_vault";
}

export function jobsOf(network: Network): JobsDeployment | null {
  return JOBS[network];
}

/** Both prices as the contracts read them (Chainlink's and the pool's, dollars per HBAR) and the gap between. */
export async function jobPrices(
  network: Network,
  jobs: JobsDeployment,
): Promise<{ poolPrice: number; oraclePrice: number; gapBps: number }> {
  const [pool, oracle, gap] = await publicClient(network).readContract({
    address: jobs.DcaScheduler.address,
    abi: dcaSchedulerAbi,
    functionName: "prices",
  });
  return { poolPrice: Number(pool) / E8, oraclePrice: Number(oracle) / E8, gapBps: Number(gap) };
}

export async function readDcaPlan(network: Network, planId: number): Promise<ChainPlan> {
  const jobs = jobsOf(network) as JobsDeployment;
  return (await publicClient(network).readContract({
    address: jobs.DcaScheduler.address,
    abi: dcaSchedulerAbi,
    functionName: "plans",
    args: [BigInt(planId)],
  })) as unknown as ChainPlan;
}

/** The newest plan with this agent and owner; plans are few, so it reads back from the last (200 at most). */
export async function findDcaPlan(network: Network, agent: Hex, owner: Hex): Promise<number | null> {
  const jobs = jobsOf(network);
  if (!jobs) return null;
  const count = Number(
    await publicClient(network).readContract({
      address: jobs.DcaScheduler.address,
      abi: dcaSchedulerAbi,
      functionName: "planCount",
    }),
  );
  for (let id = count; id >= 1 && id > count - 200; id--) {
    const p = await readDcaPlan(network, id);
    if (p.agent.toLowerCase() === agent.toLowerCase() && p.owner.toLowerCase() === owner.toLowerCase())
      return id;
  }
  return null;
}

export function planSnapshot(network: Network, planId: number, p: ChainPlan): DcaPlanSnapshot {
  const jobs = jobsOf(network);
  return {
    planId,
    active: p.active,
    baseUsd: Number(p.base) / USDC,
    minMul: p.minMulBps / 10_000,
    maxMul: p.maxMulBps / 10_000,
    periodS: Number(p.period),
    nextDueS: Number(p.nextDue),
    budgetLeftUsd: Number(p.budgetLeft) / USDC,
    spentUsd: Number(p.spent) / USDC,
    buys: Number(p.buys),
    gasDepositHbar: Number(p.gasDeposit) / TINYBARS,
    reserveHbar: jobs ? (Number(p.backstopGas) * jobs.reserveGasPrice) / TINYBARS : 0,
    backstop: p.nextSchedule,
  };
}

export async function readOrder(network: Network, id: number): Promise<ChainOrder> {
  const jobs = jobsOf(network) as JobsDeployment;
  return (await publicClient(network).readContract({
    address: jobs.OrderVault.address,
    abi: orderVaultAbi,
    functionName: "orders",
    args: [BigInt(id)],
  })) as unknown as ChainOrder;
}

export async function openOrderIds(network: Network): Promise<number[]> {
  const jobs = jobsOf(network) as JobsDeployment;
  const ids = await publicClient(network).readContract({
    address: jobs.OrderVault.address,
    abi: orderVaultAbi,
    functionName: "openOrders",
  });
  return ids.map(Number);
}

export function orderSnapshot(id: number, o: ChainOrder): OrderSnapshot {
  return {
    id,
    side: o.buyHbar ? "buy" : "sell",
    owner: o.owner,
    limit: Number(o.limitE8) / E8,
    amountIn: o.buyHbar ? Number(o.amountIn) / USDC : Number(o.amountIn) / TINYBARS,
    filledIn: o.buyHbar ? Number(o.filledIn) / USDC : Number(o.filledIn) / TINYBARS,
    gotOut: o.buyHbar ? Number(o.gotOut) / TINYBARS : Number(o.gotOut) / USDC,
    status: (["none", "open", "filled", "cancelled"] as const)[o.status] ?? "none",
    placedBy: o.placedBy,
    placedAtMs: Number(o.placedAt) * 1000,
    expiresAtMs: o.expiresAt === 0n ? null : Number(o.expiresAt) * 1000,
    venue: "order_vault",
  };
}

/** An owner's grant to an agent on the vault (zero per order: none) and the HBAR they left there for sells. */
export async function readGrant(
  network: Network,
  owner: Hex,
  agent: Hex,
): Promise<{ perOrderUsd: number; untilS: number; creditHbar: number }> {
  const jobs = jobsOf(network) as JobsDeployment;
  const client = publicClient(network);
  const [grant, credit] = await Promise.all([
    client.readContract({
      address: jobs.OrderVault.address,
      abi: orderVaultAbi,
      functionName: "grants",
      args: [owner, agent],
    }),
    client.readContract({
      address: jobs.OrderVault.address,
      abi: orderVaultAbi,
      functionName: "hbarCredit",
      args: [owner],
    }),
  ]);
  return {
    perOrderUsd: Number(grant[0]) / USDC,
    untilS: Number(grant[1]),
    creditHbar: Number(credit) / TINYBARS,
  };
}

/** Whether a grant lets its agent place orders now. */
export const grantLive = (g: { perOrderUsd: number; untilS: number }, nowS = Date.now() / 1000) =>
  g.perOrderUsd > 0 && (g.untilS === 0 || g.untilS > nowS);

const logPage = z.object({
  logs: z.array(
    z.object({
      data: z.string(),
      timestamp: z.string(),
      transaction_hash: z.string(),
      topics: z.array(z.string()).default([]),
    }),
  ),
  links: z.object({ next: z.string().nullable().optional() }).optional(),
});

export interface RawLog {
  data: Hex;
  topics: [Hex, ...Hex[]];
  atMs: number;
  txHash: string;
}

/** The mirror reads a topic-filtered range of at most 7 days. */
export const HISTORY_MS = 7 * 86_400_000 - 1_000;

/** A contract's logs since `sinceMs` (a week at most), newest first, up to `pages` of 100. */
export async function recentLogs(
  network: Network,
  contractId: string,
  sinceMs: number,
  topic1: Hex | null,
  pages: number,
  nowMs: number,
): Promise<RawLog[]> {
  // Rounded up: the mirror refuses a range of exactly seven days.
  const from = Math.ceil(Math.max(sinceMs, nowMs - HISTORY_MS) / 1000);
  const until = Math.ceil(nowMs / 1000);
  let path: string | null =
    `/contracts/${contractId}/results/logs?order=desc&limit=100&timestamp=gte:${from}&timestamp=lte:${until}` +
    (topic1 ? `&topic1=${topic1}` : "");
  const out: RawLog[] = [];
  for (let i = 0; i < pages && path; i++) {
    const page: z.infer<typeof logPage> | null = await mirrorGet(network, path, logPage);
    for (const log of page?.logs ?? []) {
      if (log.topics.length === 0) continue;
      out.push({
        data: log.data as Hex,
        topics: log.topics as [Hex, ...Hex[]],
        atMs: Math.round(Number(log.timestamp) * 1000),
        txHash: log.transaction_hash,
      });
    }
    const next: string | null = page?.links?.next ?? null;
    path = next ? next.replace(/^\/api\/v1/, "") : null;
  }
  return out;
}

const STOP_REASONS = ["owner", "budget-used", "pull-failed", "gas-deposit-used", "schedule-failed"] as const;
export type DcaStopReason = (typeof STOP_REASONS)[number];

/** One line of a plan's history, from DcaScheduler's own logs. */
export type DcaRun =
  | {
      kind: "bought";
      n: number;
      usdIn: number;
      hbarOut: number;
      price: number;
      byAgent: boolean;
      decisionSeq: number;
      atMs: number;
      txHash: string;
    }
  | {
      kind: "skipped";
      dueS: number;
      reason: string;
      byAgent: boolean;
      decisionSeq: number;
      atMs: number;
      txHash: string;
    }
  | { kind: "gas-added"; hbar: number; atMs: number; txHash: string }
  | { kind: "gas-charged"; hbar: number; atMs: number; txHash: string }
  | { kind: "backstop-failed"; dueS: number; atMs: number; txHash: string }
  | { kind: "stopped"; reason: DcaStopReason; refundHbar: number; atMs: number; txHash: string }
  | { kind: "opened"; atMs: number; txHash: string };

const bytes32Text = (b: Hex) => {
  try {
    return hexToString(b, { size: 32 }).replace(/\0+$/, "");
  } catch {
    return b;
  }
};

/** A plan's buys, skips, deposits and stop from the last week, newest first. */
export async function dcaRuns(network: Network, planId: number, nowMs = Date.now()): Promise<DcaRun[]> {
  const jobs = jobsOf(network);
  if (!jobs) return [];
  const logs = await recentLogs(network, jobs.DcaScheduler.id, 0, pad(toHex(planId)), 3, nowMs);
  const runs: DcaRun[] = [];
  for (const log of logs) {
    let ev: { eventName: string; args: Record<string, unknown> };
    try {
      ev = decodeEventLog({
        abi: dcaSchedulerAbi,
        data: log.data,
        topics: log.topics,
      }) as unknown as typeof ev;
    } catch {
      continue;
    }
    const a = ev.args;
    const at = { atMs: log.atMs, txHash: log.txHash };
    if (ev.eventName === "Bought")
      runs.push({
        kind: "bought",
        n: Number(a.n),
        usdIn: Number(a.usdcIn) / USDC,
        hbarOut: Number(a.tinybarsOut) / TINYBARS,
        price: Number(a.priceE8) / E8,
        byAgent: Boolean(a.byAgent),
        decisionSeq: Number(a.decisionSeq),
        ...at,
      });
    else if (ev.eventName === "Skipped")
      runs.push({
        kind: "skipped",
        dueS: Number(a.due),
        reason: bytes32Text(a.reason as Hex),
        byAgent: Boolean(a.byAgent),
        decisionSeq: Number(a.decisionSeq),
        ...at,
      });
    else if (ev.eventName === "GasAdded")
      runs.push({ kind: "gas-added", hbar: Number(a.amount) / TINYBARS, ...at });
    else if (ev.eventName === "GasCharged")
      runs.push({ kind: "gas-charged", hbar: (Number(a.gas) * Number(a.gasPrice)) / TINYBARS, ...at });
    else if (ev.eventName === "BackstopFailed")
      runs.push({ kind: "backstop-failed", dueS: Number(a.due), ...at });
    else if (ev.eventName === "PlanStopped")
      runs.push({
        kind: "stopped",
        reason: STOP_REASONS[Number(a.reason)] ?? "owner",
        refundHbar: Number(a.refund) / TINYBARS,
        ...at,
      });
    else if (ev.eventName === "PlanOpened") runs.push({ kind: "opened", ...at });
  }
  return runs;
}

/** An order as the agent's home shows it: its state now, and how it got there. */
export interface OrderHistory extends OrderSnapshot {
  placedTx: string;
  decisionSeq: number;
  fills: { atMs: number; txHash: string; amountIn: number; amountOut: number }[];
  cancelled: { by: Hex; atMs: number; txHash: string; decisionSeq: number } | null;
  /** Placed again at a new price: the order it became, and the price it moved to. */
  movedTo: { id: number; limit: number; atMs: number; txHash: string } | null;
  movedFrom: { id: number; limit: number } | null;
}

/** The orders an agent placed in the last week (newest first, 20 at most), with fills, cancels and moves. */
export function agentOrders(network: Network, agent: Hex, nowMs = Date.now()): Promise<OrderHistory[]> {
  return vaultOrders(network, { placedBy: agent }, nowMs);
}

/** An owner's orders from the last week, whoever placed them (their agents, or they by hand), newest first. */
export function ownerOrders(network: Network, owner: Hex, nowMs = Date.now()): Promise<OrderHistory[]> {
  return vaultOrders(network, { owner }, nowMs);
}

async function vaultOrders(
  network: Network,
  who: { placedBy?: Hex; owner?: Hex },
  nowMs: number,
): Promise<OrderHistory[]> {
  const jobs = jobsOf(network);
  if (!jobs) return [];
  const logs = await recentLogs(network, jobs.OrderVault.id, 0, null, 5, nowMs);
  const placed = new Map<number, { atMs: number; txHash: string; decisionSeq: number }>();
  const fills = new Map<number, OrderHistory["fills"]>();
  const cancels = new Map<number, NonNullable<OrderHistory["cancelled"]>>();
  const movesFrom = new Map<number, NonNullable<OrderHistory["movedTo"]>>();
  const movesTo = new Map<number, NonNullable<OrderHistory["movedFrom"]>>();
  const byPlacer = who.placedBy?.toLowerCase() ?? null;
  const byOwner = who.owner?.toLowerCase() ?? null;
  for (const log of logs) {
    let ev: { eventName: string; args: Record<string, unknown> };
    try {
      ev = decodeEventLog({ abi: orderVaultAbi, data: log.data, topics: log.topics }) as unknown as typeof ev;
    } catch {
      continue;
    }
    const a = ev.args;
    const id = Number(a.id ?? a.oldId ?? 0);
    if (
      ev.eventName === "OrderPlaced" &&
      (byPlacer === null || String(a.placedBy).toLowerCase() === byPlacer) &&
      (byOwner === null || String(a.owner).toLowerCase() === byOwner)
    )
      placed.set(id, { atMs: log.atMs, txHash: log.txHash, decisionSeq: Number(a.decisionSeq) });
    else if (ev.eventName === "OrderFilled")
      fills.set(id, [
        ...(fills.get(id) ?? []),
        { atMs: log.atMs, txHash: log.txHash, amountIn: Number(a.amountIn), amountOut: Number(a.amountOut) },
      ]);
    else if (ev.eventName === "OrderCancelled")
      cancels.set(id, {
        by: a.by as Hex,
        atMs: log.atMs,
        txHash: log.txHash,
        decisionSeq: Number(a.decisionSeq),
      });
    else if (ev.eventName === "OrderMoved") {
      const newId = Number(a.newId);
      movesFrom.set(id, { id: newId, limit: Number(a.toE8) / E8, atMs: log.atMs, txHash: log.txHash });
      movesTo.set(newId, { id, limit: Number(a.fromE8) / E8 });
    }
  }
  const ids = [...placed.keys()].sort((x, y) => y - x).slice(0, 20);
  const orders = await Promise.all(ids.map(async (id) => orderSnapshot(id, await readOrder(network, id))));
  return orders.map((o) => {
    const p = placed.get(o.id) as { atMs: number; txHash: string; decisionSeq: number };
    // Fill amounts in the order's own units: a buy pays USDC for HBAR, a sell the other way.
    const inUnit = o.side === "buy" ? USDC : TINYBARS;
    const outUnit = o.side === "buy" ? TINYBARS : USDC;
    return {
      ...o,
      placedTx: p.txHash,
      decisionSeq: p.decisionSeq,
      fills: (fills.get(o.id) ?? []).map((f) => ({
        ...f,
        amountIn: f.amountIn / inUnit,
        amountOut: f.amountOut / outUnit,
      })),
      cancelled: cancels.get(o.id) ?? null,
      movedTo: movesFrom.get(o.id) ?? null,
      movedFrom: movesTo.get(o.id) ?? null,
    };
  });
}
