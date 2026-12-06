/**
 * Each DeFi job kind's own leaderboard measure (flows/agents.md §6, D12), read from its contract's logs:
 * - Smart DCA: how far its average cost is under the period's average price (the 7-day average HBAR price);
 * - Order manager: its average fill against the price when each order was first placed (the oracle price in the
 *   decision that placed it), weighted by size.
 * - Liquidation guardian: the share of its repays and top-ups that lifted the loan's health back over its trigger,
 *   with the loan's liquidations beside it.
 * - Treasury agent: the share of its settled proposals the owners signed and ran, with what they moved and the drift
 *   (points of USDC share off the owners' target) each executed swap brought back, from its decision records.
 * Positive is better for all. Cached for a minute per agent: boards and homes read it often, the chain changes slowly.
 */
import { hbarStats } from "@kakehiki/agents";
import { SMART_DCA } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { agentOrders, dcaRuns, findDcaPlan, type OrderHistory, positionHistory } from "@kakehiki/hedera";
import { and, eq, inArray } from "drizzle-orm";
import type { Hex } from "viem";
import { db } from "./db";

type AgentRow = typeof schema.agents.$inferSelect;

export interface KindMeasure {
  /** Better than the benchmark by this share (0.018 = 1.8%); null until it has a buy or a fill. */
  value: number | null;
  /** Its cost or fill, and the benchmark, in dollars per HBAR. */
  mine: number | null;
  benchmark: number | null;
  /** Buys, or orders with fills, counted. */
  samples: number;
  /** Dollars bought, or filled. */
  volumeUsd: number;
  /** HBAR bought (DCA), moved (orders) or added as collateral (guardian). */
  hbar: number;
  /** A guardian's loan liquidated this week. */
  liquidations?: number;
  /** A Treasury agent's executed proposals, and the points of drift from its owners' target they brought back. */
  executed?: number;
  driftBackPts?: number;
}

const TTL_MS = 60_000;
const cache = new Map<string, { atMs: number; measure: KindMeasure }>();
const EMPTY: KindMeasure = { value: null, mine: null, benchmark: null, samples: 0, volumeUsd: 0, hbar: 0 };

export async function jobMeasures(
  rows: readonly AgentRow[],
  nowMs = Date.now(),
): Promise<Map<string, KindMeasure>> {
  const out = new Map<string, KindMeasure>();
  await Promise.all(
    rows
      .filter(
        (r) =>
          r.kind === "smart_dca" ||
          r.kind === "order_manager" ||
          r.kind === "liquidation_guardian" ||
          r.kind === "treasury",
      )
      .map(async (row) => {
        const hit = cache.get(row.id);
        if (hit && nowMs - hit.atMs < TTL_MS) {
          out.set(row.id, hit.measure);
          return;
        }
        const measure = await (row.kind === "smart_dca"
          ? dcaMeasure(row, nowMs)
          : row.kind === "order_manager"
            ? ordersMeasure(row, nowMs)
            : row.kind === "treasury"
              ? treasuryMeasure(row)
              : guardianMeasure(row, nowMs)
        ).catch(() => EMPTY);
        cache.set(row.id, { atMs: nowMs, measure });
        out.set(row.id, measure);
      }),
  );
  return out;
}

type ProposalRow = typeof schema.treasuryProposals.$inferSelect;

/** A swap proposal's dollars and HBAR, at the quote it was made at. */
function swapSize(p: ProposalRow): { usd: number; hbar: number } {
  if (p.move.kind !== "swap") return { usd: 0, hbar: 0 };
  const price = p.quote?.usdPerHbar ?? 0;
  if (p.move.from === "USDC") {
    const usd = Number(p.move.amountIn) / 1e6;
    return { usd, hbar: price > 0 ? usd / price : 0 };
  }
  const hbar = Number(p.move.amountIn) / 1e8;
  return { usd: hbar * price, hbar };
}

async function treasuryMeasure(row: AgentRow): Promise<KindMeasure> {
  const proposals = await db()
    .select()
    .from(schema.treasuryProposals)
    .where(eq(schema.treasuryProposals.agentId, row.id));
  if (!proposals.length) return EMPTY;
  const settled = proposals.filter((p) => p.state !== "waiting");
  const executed = proposals.filter((p) => p.state === "executed");
  const seqs = executed.flatMap((p) => (p.decisionSeq === null ? [] : [p.decisionSeq]));
  const decided = seqs.length
    ? await db()
        .select({ n: schema.decisions.n, inputs: schema.decisions.inputs })
        .from(schema.decisions)
        .where(and(eq(schema.decisions.agentId, row.id), inArray(schema.decisions.n, seqs)))
    : [];
  // Each executed swap's drift before (its decision's share) less after (the share it aimed for), in points.
  let driftBackPts = 0;
  for (const d of decided) {
    const i = d.inputs as {
      terms?: { targetUsdcPct?: number };
      plan?: { sharePct?: number | null; pick?: { kind?: string; shareAfter?: number } | null };
    };
    const target = i.terms?.targetUsdcPct;
    const before = i.plan?.sharePct;
    const after = i.plan?.pick?.kind === "swap" ? i.plan.pick.shareAfter : undefined;
    if (target === undefined || before == null || after === undefined) continue;
    driftBackPts += Math.abs(before - target) - Math.abs(after - target);
  }
  const moved = executed.map(swapSize);
  return {
    value: settled.length ? executed.length / settled.length : null,
    mine: null,
    benchmark: null,
    samples: proposals.length,
    volumeUsd: moved.reduce((sum, m) => sum + m.usd, 0),
    hbar: moved.reduce((sum, m) => sum + m.hbar, 0),
    executed: executed.length,
    driftBackPts,
  };
}

async function guardianMeasure(row: AgentRow, nowMs: number): Promise<KindMeasure> {
  if (!row.ownerEvm || !row.evmAddress) return EMPTY;
  const agent = row.evmAddress.toLowerCase();
  const trigger = (row.settings as { guardian?: { trigger?: number } }).guardian?.trigger ?? 1.25;
  const events = await positionHistory(row.net, row.ownerEvm as Hex, nowMs);
  let samples = 0;
  let rescued = 0;
  let usd = 0;
  let hbar = 0;
  let liquidations = 0;
  for (const e of events) {
    if (e.kind === "liquidated") liquidations += 1;
    if (
      (e.kind === "guardian-repaid" || e.kind === "guardian-topped-up") &&
      e.agent.toLowerCase() === agent
    ) {
      samples += 1;
      usd += e.usd;
      if (e.kind === "guardian-topped-up") hbar += e.hbar;
      if (e.healthAfter >= trigger) rescued += 1;
    }
  }
  return {
    value: samples ? rescued / samples : null,
    mine: null,
    benchmark: null,
    samples,
    volumeUsd: usd,
    hbar,
    liquidations,
  };
}

async function dcaMeasure(row: AgentRow, nowMs: number): Promise<KindMeasure> {
  const known = (row.settings as { dcaPlanId?: number }).dcaPlanId;
  const planId =
    known ??
    (row.ownerEvm && row.evmAddress
      ? await findDcaPlan(row.net, row.evmAddress as Hex, row.ownerEvm as Hex)
      : null);
  if (!planId) return EMPTY;
  const runs = await dcaRuns(row.net, planId, nowMs);
  let usd = 0;
  let hbar = 0;
  let samples = 0;
  for (const r of runs)
    if (r.kind === "bought") {
      usd += r.usdIn;
      hbar += r.hbarOut;
      samples += 1;
    }
  if (hbar <= 0) return { ...EMPTY, samples };
  const stats = await hbarStats(SMART_DCA.averageDays, nowMs).catch(() => null);
  const mine = usd / hbar;
  const benchmark = stats?.average ?? null;
  return {
    value: benchmark ? (benchmark - mine) / benchmark : null,
    mine,
    benchmark,
    samples,
    volumeUsd: usd,
    hbar,
  };
}

async function ordersMeasure(row: AgentRow, nowMs: number): Promise<KindMeasure> {
  if (!row.evmAddress) return EMPTY;
  const orders = await agentOrders(row.net, row.evmAddress as Hex, nowMs);
  const byId = new Map(orders.map((o) => [o.id, o]));
  // The first order of a chain of moves: the price it was placed against is the benchmark for all its fills.
  const root = (o: OrderHistory) => {
    let at = o;
    for (let hops = 0; at.movedFrom && hops < 20; hops++) {
      const prev = byId.get(at.movedFrom.id);
      if (!prev) break;
      at = prev;
    }
    return at;
  };
  const filled = orders.filter((o) => o.fills.length > 0);
  if (filled.length === 0) return EMPTY;
  const seqs = [...new Set(filled.map((o) => root(o).decisionSeq).filter((x) => x > 0))];
  const placedAt = new Map<number, number>();
  if (seqs.length) {
    const rows = await db()
      .select({ seq: schema.decisions.decisionSeq, inputs: schema.decisions.inputs })
      .from(schema.decisions)
      .where(and(eq(schema.decisions.agentId, row.id), inArray(schema.decisions.decisionSeq, seqs)));
    for (const r of rows) {
      const price = (r.inputs as { prices?: { oraclePrice?: number } }).prices?.oraclePrice;
      if (r.seq !== null && typeof price === "number" && price > 0) placedAt.set(r.seq, price);
    }
  }
  let weighted = 0;
  let weight = 0;
  let fillUsd = 0;
  let hbar = 0;
  let mineSum = 0;
  let benchSum = 0;
  for (const o of filled) {
    const inSum = o.fills.reduce((s, f) => s + f.amountIn, 0);
    const outSum = o.fills.reduce((s, f) => s + f.amountOut, 0);
    if (inSum <= 0 || outSum <= 0) continue;
    // A buy pays USDC for HBAR, a sell the other way: both as dollars per HBAR.
    const usd = o.side === "buy" ? inSum : outSum;
    const coins = o.side === "buy" ? outSum : inSum;
    const fill = usd / coins;
    fillUsd += usd;
    hbar += coins;
    const p0 = placedAt.get(root(o).decisionSeq);
    if (!p0) continue;
    const better = o.side === "buy" ? (p0 - fill) / p0 : (fill - p0) / p0;
    weighted += better * usd;
    weight += usd;
    mineSum += fill * usd;
    benchSum += p0 * usd;
  }
  return {
    value: weight > 0 ? weighted / weight : null,
    mine: weight > 0 ? mineSum / weight : null,
    benchmark: weight > 0 ? benchSum / weight : null,
    samples: filled.length,
    volumeUsd: fillUsd,
    hbar,
  };
}
