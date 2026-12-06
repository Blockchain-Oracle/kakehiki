/**
 * The borrow place's read (flows/defi-jobs.md §3): the market's size and rates, the owner's position with its health
 * and liquidation price, their guard and the guardian agent behind it, and the position's history this week, each
 * guardian line tied to its decision. All public chain data, read by the owner's EVM address.
 */
import { BORROW, NETWORK_CONFIG, type Network, OUR_ACCOUNTS } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import {
  type BorrowMarketSnapshot,
  type GuardSnapshot,
  type PositionEvent,
  positionHistory,
  readBorrowMarket,
  readBorrowPosition,
  readGuard,
  recentBorrowers,
} from "@kakehiki/hedera";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Hex } from "viem";
import { db } from "./db";
import { decisionsBySeq, type WhyRef } from "./jobs";

export interface PositionView {
  collateralHbar: number;
  debtUsd: number;
  health: number | null;
  liquidationPrice: number | null;
  /** Morpho's borrow shares, as a decimal string: "Repay all" repays by shares. */
  borrowShares: string;
  usdPerHbar: number;
}

export interface GuardianRef {
  id: string;
  name: string;
  evmAddress: string | null;
  state: string;
}

/** One position on the market, for the public list: whose (the House is named), its numbers, its guard. */
export interface MarketPosition {
  owner: Hex;
  house: boolean;
  position: PositionView;
  guard: GuardSnapshot | null;
  guardian: GuardianRef | null;
}

export interface BorrowView {
  market: BorrowMarketSnapshot | null;
  position: PositionView | null;
  guard: GuardSnapshot | null;
  guardian: GuardianRef | null;
  history: (PositionEvent & { decision?: WhyRef | null })[];
  contracts: { morpho: string; oracle: string; guardian: string | null; marketId: string } | null;
  /** Every open position on the market this week, riskiest first. */
  positions: MarketPosition[];
  atMs: number;
}

const POSITIONS_MAX = 20;
const POSITIONS_TTL_MS = 15_000;
const positionsCache = new Map<Network, { atMs: number; rows: Promise<MarketPosition[]> }>();
const houseAlias = new Map<Network, Promise<string | null>>();

/** The House's EVM address, from the mirror node (its account is in `OUR_ACCOUNTS`). */
function houseAddress(net: Network): Promise<string | null> {
  const id = OUR_ACCOUNTS[net].house;
  if (!id) return Promise.resolve(null);
  let found = houseAlias.get(net);
  if (!found) {
    found = fetch(`${NETWORK_CONFIG[net].mirrorUrl}/api/v1/accounts/${id}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ evm_address?: string }>) : {}))
      .then((a: { evm_address?: string }) => a.evm_address?.toLowerCase() ?? null)
      .catch(() => null);
    houseAlias.set(net, found);
  }
  return found;
}

async function loadPositions(net: Network, nowMs: number): Promise<MarketPosition[]> {
  const [owners, house] = await Promise.all([recentBorrowers(net, nowMs), houseAddress(net)]);
  const rows = await Promise.all(
    owners.slice(0, POSITIONS_MAX).map(async (owner): Promise<MarketPosition | null> => {
      const [position, guard] = await Promise.all([
        readBorrowPosition(net, owner).catch(() => null),
        readGuard(net, owner).catch(() => null),
      ]);
      if (!position || (position.collateralHbar <= 0 && position.debtUsd <= 0)) return null;
      return {
        owner,
        house: owner.toLowerCase() === house,
        position: { ...position, borrowShares: position.borrowShares.toString() },
        guard,
        guardian: guard ? await guardianFor(net, guard.agent) : null,
      };
    }),
  );
  return rows
    .filter((r): r is MarketPosition => r !== null)
    .sort((a, b) => (a.position.health ?? Infinity) - (b.position.health ?? Infinity));
}

/** The market's open positions, read at most every 15 s per network (each is three chain reads). */
export function readPositions(net: Network, nowMs = Date.now()): Promise<MarketPosition[]> {
  const cached = positionsCache.get(net);
  if (cached && nowMs - cached.atMs < POSITIONS_TTL_MS) return cached.rows;
  const rows = loadPositions(net, nowMs).catch(() => []);
  positionsCache.set(net, { atMs: nowMs, rows });
  return rows;
}

/** The owner's guardian agent: theirs, live, and the one their guard names. */
async function guardianFor(net: Network, agent: Hex): Promise<GuardianRef | null> {
  const rows = await db()
    .select({
      id: schema.agents.id,
      name: schema.agents.name,
      evmAddress: schema.agents.evmAddress,
      state: schema.agents.state,
    })
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.net, net),
        eq(schema.agents.kind, "liquidation_guardian"),
        isNull(schema.agents.deletedAt),
        sql`lower(${schema.agents.evmAddress}) = ${agent.toLowerCase()}`,
      ),
    )
    .limit(1)
    .catch(() => []);
  return rows[0] ?? null;
}

export async function readBorrow(net: Network, owner: Hex | null, nowMs = Date.now()): Promise<BorrowView> {
  const market = BORROW[net];
  const contracts = market
    ? {
        morpho: market.Morpho.id,
        oracle: market.oracle.id,
        guardian: market.guardian?.id ?? null,
        marketId: market.marketId,
      }
    : null;
  if (!market)
    return {
      market: null,
      position: null,
      guard: null,
      guardian: null,
      history: [],
      contracts,
      positions: [],
      atMs: nowMs,
    };
  const [snapshot, position, guard, history, positions] = await Promise.all([
    readBorrowMarket(net, nowMs).catch(() => null),
    owner ? readBorrowPosition(net, owner).catch(() => null) : Promise.resolve(null),
    owner ? readGuard(net, owner).catch(() => null) : Promise.resolve(null),
    owner ? positionHistory(net, owner, nowMs).catch(() => []) : Promise.resolve([]),
    readPositions(net, nowMs),
  ]);
  const guardian = guard ? await guardianFor(net, guard.agent) : null;
  const seqs = history.flatMap((e) =>
    e.kind === "guardian-repaid" || e.kind === "guardian-topped-up" ? [e.decisionSeq] : [],
  );
  const why = guardian ? await decisionsBySeq(guardian.id, seqs) : new Map<number, WhyRef>();
  return {
    market: snapshot,
    position: position ? { ...position, borrowShares: position.borrowShares.toString() } : null,
    guard,
    guardian,
    history: history.map((e) =>
      e.kind === "guardian-repaid" || e.kind === "guardian-topped-up"
        ? { ...e, decision: why.get(e.decisionSeq) ?? null }
        : e,
    ),
    contracts,
    positions,
    atMs: nowMs,
  };
}
