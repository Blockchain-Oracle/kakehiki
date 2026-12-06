import {
  BORROW,
  type BorrowDeployment,
  entityIdToEvmAddress,
  HEALTH_BPS,
  liquidationPrice,
  morphoAbi,
  morphoGuardianAbi,
  NETWORK_CONFIG,
  type Network,
  USDC_DECIMALS,
} from "@kakehiki/core";
import { decodeEventLog, type Hex, pad } from "viem";
import { publicClient } from "./evm";
import { recentLogs } from "./jobs";

/*
 * The borrow market and the Liquidation guardian, read the way the borrow place, the guardian's home and the worker
 * all need them: the market's size and rates, one owner's position with its health and liquidation price, their guard,
 * and what happened to the position, from Morpho's and the guardian's own logs on the mirror node.
 */

const USDC = 10 ** USDC_DECIMALS;
const TINYBARS = 1e8;
const WAD = 1e18;
const YEAR_S = 31_536_000;
/** Morpho's oracle scale for WHBAR (8 decimals) priced in USDC (6): price / 1e36 × 1e8 / 1e6 = USD per HBAR. */
const PRICE_TO_USD = 1e-34;
const NO_DEBT = 2 ** 32 - 1;

export function borrowOn(network: Network): BorrowDeployment | null {
  return BORROW[network];
}

/** The market's parameters, as Morpho and the guardian take them. */
export function borrowParams(network: Network) {
  const market = BORROW[network];
  if (!market) throw new Error(`No borrow market on ${network}`);
  const config = NETWORK_CONFIG[network];
  return {
    loanToken: entityIdToEvmAddress(config.usdc) as Hex,
    collateralToken: entityIdToEvmAddress(config.whbar) as Hex,
    oracle: market.oracle.address,
    irm: market.irm,
    lltv: BigInt(market.lltv),
  } as const;
}

export interface BorrowMarketSnapshot {
  supplyUsd: number;
  borrowUsd: number;
  /** USDC a new borrow can take now. */
  liquidityUsd: number;
  utilization: number;
  /** Yearly rates, as fractions (0.061 = 6.1%). */
  borrowApr: number;
  supplyApr: number;
  usdPerHbar: number;
  lltv: number;
  atMs: number;
}

export async function readBorrowMarket(
  network: Network,
  nowMs = Date.now(),
): Promise<BorrowMarketSnapshot | null> {
  const market = BORROW[network];
  if (!market) return null;
  const client = publicClient(network);
  const params = borrowParams(network);
  const [m, price] = await Promise.all([
    client.readContract({
      address: market.Morpho.address,
      abi: morphoAbi,
      functionName: "market",
      args: [market.marketId as Hex],
    }),
    client.readContract({
      address: market.oracle.address,
      abi: [
        {
          type: "function",
          name: "price",
          stateMutability: "view",
          inputs: [],
          outputs: [{ type: "uint256" }],
        },
      ],
      functionName: "price",
    }),
  ]);
  const [totalSupplyAssets, , totalBorrowAssets, , lastUpdate, fee] = m;
  const rate = await client
    .readContract({
      address: market.irm,
      abi: [
        {
          type: "function",
          name: "borrowRateView",
          stateMutability: "view",
          inputs: [
            {
              type: "tuple",
              components: [
                { name: "loanToken", type: "address" },
                { name: "collateralToken", type: "address" },
                { name: "oracle", type: "address" },
                { name: "irm", type: "address" },
                { name: "lltv", type: "uint256" },
              ],
            },
            {
              type: "tuple",
              components: [
                { name: "totalSupplyAssets", type: "uint128" },
                { name: "totalSupplyShares", type: "uint128" },
                { name: "totalBorrowAssets", type: "uint128" },
                { name: "totalBorrowShares", type: "uint128" },
                { name: "lastUpdate", type: "uint128" },
                { name: "fee", type: "uint128" },
              ],
            },
          ],
          outputs: [{ type: "uint256" }],
        },
      ],
      functionName: "borrowRateView",
      args: [
        params,
        {
          totalSupplyAssets: m[0],
          totalSupplyShares: m[1],
          totalBorrowAssets: m[2],
          totalBorrowShares: m[3],
          lastUpdate,
          fee,
        },
      ],
    })
    .catch(() => BigInt(0));
  const supplyUsd = Number(totalSupplyAssets) / USDC;
  const borrowUsd = Number(totalBorrowAssets) / USDC;
  const utilization = supplyUsd > 0 ? borrowUsd / supplyUsd : 0;
  const borrowApr = (Number(rate) * YEAR_S) / WAD;
  return {
    supplyUsd,
    borrowUsd,
    liquidityUsd: Math.max(0, supplyUsd - borrowUsd),
    utilization,
    borrowApr,
    supplyApr: borrowApr * utilization * (1 - Number(fee) / WAD),
    usdPerHbar: Number(price) * PRICE_TO_USD,
    lltv: Number(market.lltv) / WAD,
    atMs: nowMs,
  };
}

export interface BorrowPositionSnapshot {
  collateralHbar: number;
  /** What it owes now, interest to this second included. */
  debtUsd: number;
  /** Null when it owes nothing. */
  health: number | null;
  liquidationPrice: number | null;
  borrowShares: bigint;
  usdPerHbar: number;
}

/** One owner's position, through the guardian's `health` (Morpho's own math, interest to this second). */
export async function readBorrowPosition(
  network: Network,
  owner: Hex,
): Promise<BorrowPositionSnapshot | null> {
  const market = BORROW[network];
  if (!market?.guardian) return null;
  const client = publicClient(network);
  const [h, position] = await Promise.all([
    client.readContract({
      address: market.guardian.address,
      abi: morphoGuardianAbi,
      functionName: "health",
      args: [owner],
    }),
    client.readContract({
      address: market.Morpho.address,
      abi: morphoAbi,
      functionName: "position",
      args: [market.marketId as Hex, owner],
    }),
  ]);
  const [healthBps, debt, collateral, price] = h;
  const collateralHbar = Number(collateral) / TINYBARS;
  const debtUsd = Number(debt) / USDC;
  return {
    collateralHbar,
    debtUsd,
    health: Number(healthBps) >= NO_DEBT ? null : Number(healthBps) / HEALTH_BPS,
    liquidationPrice: liquidationPrice(collateralHbar, debtUsd, Number(market.lltv) / WAD),
    borrowShares: position[1],
    usdPerHbar: Number(price) * PRICE_TO_USD,
  };
}

export interface GuardSnapshot {
  agent: Hex;
  trigger: number;
  target: number;
  perActionUsd: number;
  budgetLeftUsd: number;
  spentUsd: number;
  /** Unix seconds; 0 = until revoked. */
  untilS: number;
  actions: number;
}

/** The owner's guard on the guardian contract, or null when none is set. */
export async function readGuard(network: Network, owner: Hex): Promise<GuardSnapshot | null> {
  const market = BORROW[network];
  if (!market?.guardian) return null;
  const g = await publicClient(network).readContract({
    address: market.guardian.address,
    abi: morphoGuardianAbi,
    functionName: "guardOf",
    args: [owner],
  });
  if (/^0x0{40}$/i.test(g.agent)) return null;
  return {
    agent: g.agent,
    trigger: g.triggerBps / HEALTH_BPS,
    target: g.targetBps / HEALTH_BPS,
    perActionUsd: Number(g.perActionUsd) / USDC,
    budgetLeftUsd: Number(g.budgetLeftUsd) / USDC,
    spentUsd: Number(g.spentUsd) / USDC,
    untilS: Number(g.until),
    actions: g.actions,
  };
}

export function guardLive(guard: GuardSnapshot | null, nowMs = Date.now()): boolean {
  return guard !== null && (guard.untilS === 0 || guard.untilS * 1000 > nowMs);
}

/** One line of a position's history: the owner's own actions on Morpho, a guardian's, and a liquidation. */
export type PositionEvent =
  | { kind: "collateral-in" | "collateral-out"; hbar: number; by: Hex; atMs: number; txHash: string }
  | { kind: "borrowed" | "repaid"; usd: number; by: Hex; atMs: number; txHash: string }
  | {
      kind: "liquidated";
      repaidUsd: number;
      seizedHbar: number;
      badDebtUsd: number;
      by: Hex;
      atMs: number;
      txHash: string;
    }
  | {
      kind: "guardian-repaid";
      usd: number;
      healthBefore: number;
      healthAfter: number;
      agent: Hex;
      decisionSeq: number;
      atMs: number;
      txHash: string;
    }
  | {
      kind: "guardian-topped-up";
      hbar: number;
      usd: number;
      healthBefore: number;
      healthAfter: number;
      agent: Hex;
      decisionSeq: number;
      atMs: number;
      txHash: string;
    }
  | { kind: "guarded"; agent: Hex; atMs: number; txHash: string }
  | { kind: "guard-revoked"; atMs: number; txHash: string };

const same = (a: unknown, b: Hex) => typeof a === "string" && a.toLowerCase() === b.toLowerCase();

/**
 * The owner's position history this week, newest first: Morpho's events on our market that name the owner (as
 * onBehalf or borrower), and the guardian's for their guard. A guardian's repay or top-up also shows in Morpho's log
 * (by the guardian contract); those lines are left to the guardian's own, which carry the decision.
 */
export async function positionHistory(
  network: Network,
  owner: Hex,
  nowMs = Date.now(),
): Promise<PositionEvent[]> {
  const market = BORROW[network];
  if (!market) return [];
  const guardian = market.guardian;
  const [morphoLogs, guardLogs] = await Promise.all([
    recentLogs(network, market.Morpho.id, 0, market.marketId as Hex, 5, nowMs),
    guardian ? recentLogs(network, guardian.id, 0, pad(owner), 3, nowMs) : Promise.resolve([]),
  ]);
  const out: PositionEvent[] = [];
  for (const log of morphoLogs) {
    let ev: { eventName: string; args: Record<string, unknown> };
    try {
      ev = decodeEventLog({ abi: morphoAbi, data: log.data, topics: log.topics }) as unknown as typeof ev;
    } catch {
      continue;
    }
    const a = ev.args;
    const at = { atMs: log.atMs, txHash: log.txHash };
    const byGuardian = guardian && same(a.caller, guardian.address);
    if (ev.eventName === "SupplyCollateral" && same(a.onBehalf, owner) && !byGuardian)
      out.push({ kind: "collateral-in", hbar: Number(a.assets) / TINYBARS, by: a.caller as Hex, ...at });
    else if (ev.eventName === "WithdrawCollateral" && same(a.onBehalf, owner))
      out.push({ kind: "collateral-out", hbar: Number(a.assets) / TINYBARS, by: a.caller as Hex, ...at });
    else if (ev.eventName === "Borrow" && same(a.onBehalf, owner))
      out.push({ kind: "borrowed", usd: Number(a.assets) / USDC, by: a.caller as Hex, ...at });
    else if (ev.eventName === "Repay" && same(a.onBehalf, owner) && !byGuardian)
      out.push({ kind: "repaid", usd: Number(a.assets) / USDC, by: a.caller as Hex, ...at });
    else if (ev.eventName === "Liquidate" && same(a.borrower, owner))
      out.push({
        kind: "liquidated",
        repaidUsd: Number(a.repaidAssets) / USDC,
        seizedHbar: Number(a.seizedAssets) / TINYBARS,
        badDebtUsd: Number(a.badDebtAssets) / USDC,
        by: a.caller as Hex,
        ...at,
      });
  }
  for (const log of guardLogs) {
    let ev: { eventName: string; args: Record<string, unknown> };
    try {
      ev = decodeEventLog({
        abi: morphoGuardianAbi,
        data: log.data,
        topics: log.topics,
      }) as unknown as typeof ev;
    } catch {
      continue;
    }
    const a = ev.args;
    const at = { atMs: log.atMs, txHash: log.txHash };
    if (ev.eventName === "Repaid")
      out.push({
        kind: "guardian-repaid",
        usd: Number(a.assets) / USDC,
        healthBefore: Number(a.healthBeforeBps) / HEALTH_BPS,
        healthAfter: Number(a.healthAfterBps) / HEALTH_BPS,
        agent: a.agent as Hex,
        decisionSeq: Number(a.decisionSeq),
        ...at,
      });
    else if (ev.eventName === "ToppedUp")
      out.push({
        kind: "guardian-topped-up",
        hbar: Number(a.whbar) / TINYBARS,
        usd: Number(a.usdValue) / USDC,
        healthBefore: Number(a.healthBeforeBps) / HEALTH_BPS,
        healthAfter: Number(a.healthAfterBps) / HEALTH_BPS,
        agent: a.agent as Hex,
        decisionSeq: Number(a.decisionSeq),
        ...at,
      });
    else if (ev.eventName === "Guarded") out.push({ kind: "guarded", agent: a.agent as Hex, ...at });
    else if (ev.eventName === "Revoked") out.push({ kind: "guard-revoked", ...at });
  }
  return out.sort((x, y) => y.atMs - x.atMs);
}

/** Every borrower with a position this week, from Morpho's Borrow and SupplyCollateral logs on our market. */
export async function recentBorrowers(network: Network, nowMs = Date.now()): Promise<Hex[]> {
  const market = BORROW[network];
  if (!market) return [];
  const logs = await recentLogs(network, market.Morpho.id, 0, market.marketId as Hex, 5, nowMs);
  const seen = new Set<string>();
  for (const log of logs) {
    try {
      const ev = decodeEventLog({ abi: morphoAbi, data: log.data, topics: log.topics }) as unknown as {
        eventName: string;
        args: Record<string, unknown>;
      };
      if (ev.eventName === "Borrow" || ev.eventName === "SupplyCollateral")
        seen.add(String(ev.args.onBehalf).toLowerCase());
    } catch {
      // Another event shape: not a borrower line.
    }
  }
  return [...seen] as Hex[];
}
