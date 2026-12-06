/**
 * Reads DcaScheduler and OrderVault (the DeFi jobs) as the worker and the web app both need them: a plan by its agent
 * and owner, the vault's open orders, an owner's grant to an agent, and the two prices the contracts guard on.
 */
import { dcaSchedulerAbi, JOBS, type JobsDeployment, type Network, orderVaultAbi } from "@kakehiki/core";
import type { Hex } from "viem";
import { publicClient } from "./evm";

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
