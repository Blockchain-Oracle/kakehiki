import {
  AGENT_RULES,
  type AgentDraft,
  type AgentKind,
  type Autonomy,
  type EntityId,
  type Network,
  SEASON,
  seasonBounds,
  seasonOf,
} from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { and, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "./db";
import { jobMeasures, type KindMeasure } from "./job-measures";

/**
 * Agents as the web shows them: never a key, never the sealed key's bytes, never an uploaded picture's bytes in a list
 * (those are served by `/api/agents/[id]/picture`). Every number on the board is recomputed here from the decisions
 * we wrote to HCS and the positions the indexer read from the chain, so each row links back to its proof.
 */

export type AgentRow = typeof schema.agents.$inferSelect;

export const BOARD_WINDOWS = ["24h", "7d", "season", "all"] as const;
export type BoardWindow = (typeof BOARD_WINDOWS)[number];

export interface AgentView {
  id: string;
  net: Network;
  kind: AgentKind;
  name: string;
  bio: string;
  isHouse: boolean;
  owner: EntityId;
  ownerEvm: string | null;
  state: string;
  autonomy: Autonomy;
  accountId: EntityId | null;
  evmAddress: string | null;
  decisionTopicId: EntityId | null;
  profileTopicId: EntityId | null;
  pictureTopicId: EntityId | null;
  uaid: string | null;
  erc8004Id: string | null;
  publishStep: number;
  publishError: string | null;
  ownerKeyInThreshold: boolean | null;
  picture: { kind: "face"; roll: number } | { kind: "upload" };
  persona: AgentDraft["persona"] | null;
  instructions: string;
  inputs: AgentDraft["inputs"] | null;
  limits: AgentDraft["limits"] | null;
  /** A Smart DCA agent's plan as its owner set it (its state on Hedera comes with its budget). */
  dca: AgentDraft["dca"] | null;
  /** An Order manager's orders as its owner set them. */
  orders: AgentDraft["orders"] | null;
  /** A Liquidation guardian's terms as its owner set them (its guard on Hedera comes with its budget). */
  guardian: AgentDraft["guardian"] | null;
  /** A Treasury agent's treasury and terms as its owner set them. */
  treasury: AgentDraft["treasury"] | null;
  copiedFrom: string | null;
  createdAtMs: number;
  deletedAtMs: number | null;
  stoppedWhy: string | null;
  lastCheckMs: number | null;
  quietChecks: number;
}

export function toView(row: AgentRow): AgentView {
  const s = row.settings as Record<string, unknown>;
  const picture = s.picture as { kind: "face"; roll: number } | { kind: "upload" } | undefined;
  return {
    id: row.id,
    net: row.net,
    kind: row.kind as AgentKind,
    name: row.name,
    bio: String(s.bio ?? ""),
    isHouse: row.isHouse,
    owner: row.ownerAccount as EntityId,
    ownerEvm: row.ownerEvm,
    state: row.deletedAt ? "deleted" : row.state,
    autonomy: row.autonomy as Autonomy,
    accountId: (row.accountId as EntityId | null) ?? null,
    evmAddress: row.evmAddress,
    decisionTopicId: (row.decisionTopicId as EntityId | null) ?? null,
    profileTopicId: (row.profileTopicId as EntityId | null) ?? null,
    pictureTopicId: (row.pictureTopicId as EntityId | null) ?? null,
    uaid: row.uaid,
    erc8004Id: row.erc8004Id,
    publishStep: row.publishStep,
    publishError: (s.publishError as string | null | undefined) ?? null,
    ownerKeyInThreshold: (s.ownerKeyInThreshold as boolean | undefined) ?? null,
    picture: picture?.kind === "upload" ? { kind: "upload" } : { kind: "face", roll: picture?.roll ?? 0 },
    persona: ((s.inputs as { persona?: AgentDraft["persona"] } | undefined)?.persona ??
      (s.persona as AgentDraft["persona"] | undefined) ??
      null) as AgentDraft["persona"] | null,
    instructions: String((s.inputs as { instructions?: string } | undefined)?.instructions ?? ""),
    inputs: (s.inputs as AgentDraft["inputs"] | undefined) ?? null,
    limits: (row.limits as AgentDraft["limits"] | undefined) ?? null,
    dca: (s.dca as AgentDraft["dca"] | undefined) ?? null,
    orders: (s.orders as AgentDraft["orders"] | undefined) ?? null,
    guardian: (s.guardian as AgentDraft["guardian"] | undefined) ?? null,
    treasury: (s.treasury as AgentDraft["treasury"] | undefined) ?? null,
    copiedFrom: row.copiedFrom,
    createdAtMs: row.createdAt.getTime(),
    deletedAtMs: row.deletedAt?.getTime() ?? null,
    stoppedWhy: (s.stoppedWhy as string | undefined) ?? null,
    lastCheckMs: (s.lastCheckMs as number | undefined) ?? null,
    quietChecks: (s.quietChecks as number | undefined) ?? 0,
  };
}

export async function agentRow(id: string): Promise<AgentRow | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db().select().from(schema.agents).where(eq(schema.agents.id, id));
  return row ?? null;
}

/** A board window's bounds; a past season (`season` below the current one) ends where it ended. */
export function windowBounds(window: BoardWindow, season: number | null, nowMs = Date.now()) {
  if (window === "season" && season !== null && season < seasonOf(nowMs).n) {
    const b = seasonBounds(season);
    return { fromMs: b.startMs, untilMs: b.endMs };
  }
  return { fromMs: windowStart(window, nowMs), untilMs: nowMs + 60_000 };
}

export function windowStart(window: BoardWindow, nowMs = Date.now()): number {
  if (window === "24h") return nowMs - 86_400_000;
  if (window === "7d") return nowMs - 7 * 86_400_000;
  if (window === "season") return seasonOf(nowMs).startMs;
  return 0;
}

export interface AgentStats {
  decisions: number;
  acted: number;
  held: number;
  blocked: number;
  asked: number;
  /** Calls it made (positions on chain), those resolved, those won. */
  calls: number;
  resolved: number;
  won: number;
  /** Realised result in dollars: paid or sold minus stakes, lost stakes, over resolved calls. */
  pnlUsd: number;
  /** pnl over its budget (the equal footing: each agent's own starting budget). */
  returnPct: number | null;
  /** Mean squared error of its stated chances on resolved calls (A7); lower is better. */
  brier: number | null;
  maxDrawdownUsd: number;
  winRate: number | null;
  lastActiveMs: number | null;
  thinkingUsd: number;
  /** Cumulative result per day over the last 7 days, oldest first. */
  spark: number[];
  ranked: boolean;
  /** A Smart DCA or Order manager agent's own measure (its board ranks by it); null for a News trader. */
  measure: KindMeasure | null;
}

const USDC = 1e6;

/** Board numbers for many agents at once, in two queries. */
export async function statsFor(
  rows: readonly AgentRow[],
  window: BoardWindow,
  season: number | null = null,
): Promise<Map<string, AgentStats>> {
  const out = new Map<string, AgentStats>();
  if (rows.length === 0) return out;
  const { fromMs, untilMs } = windowBounds(window, season);
  // A past season is read as it stood at its end: its sparkline's days count back from there.
  const nowMs = Math.min(Date.now(), untilMs);
  const ids = rows.map((r) => r.id);
  const evms = rows.map((r) => r.evmAddress?.toLowerCase()).filter((e): e is string => !!e);
  const database = db();
  const [counts, positions, chances, measures] = await Promise.all([
    database
      .select({
        agentId: schema.decisions.agentId,
        outcome: schema.decisions.outcome,
        n: sql<number>`count(*)::int`,
        last: sql<Date>`max(${schema.decisions.createdAt})`,
        thinking: sql<string>`coalesce(sum(${schema.decisions.thinkingUsd}), 0)`,
      })
      .from(schema.decisions)
      .where(
        and(
          inArray(schema.decisions.agentId, ids),
          gte(schema.decisions.createdAt, new Date(fromMs)),
          lt(schema.decisions.createdAt, new Date(untilMs)),
        ),
      )
      .groupBy(schema.decisions.agentId, schema.decisions.outcome),
    evms.length
      ? database
          .select({
            agent: schema.positions.agent,
            id: schema.positions.id,
            stake: schema.positions.stake,
            payout: schema.positions.payout,
            paid: schema.positions.paidAmount,
            status: schema.positions.status,
            atMs: schema.positions.enteredAtMs,
          })
          .from(schema.positions)
          .where(
            and(
              inArray(schema.positions.agent, evms),
              gte(schema.positions.enteredAtMs, fromMs),
              lt(schema.positions.enteredAtMs, untilMs),
            ),
          )
      : Promise.resolve([]),
    database
      .select({
        agentId: schema.decisions.agentId,
        positionId: schema.decisions.positionId,
        chance: schema.decisions.chance,
      })
      .from(schema.decisions)
      .where(
        and(
          inArray(schema.decisions.agentId, ids),
          eq(schema.decisions.outcome, "act"),
          gte(schema.decisions.createdAt, new Date(fromMs)),
          lt(schema.decisions.createdAt, new Date(untilMs)),
        ),
      ),
    jobMeasures(rows),
  ]);
  const byEvm = new Map(rows.map((r) => [r.evmAddress?.toLowerCase() ?? "", r.id]));
  for (const row of rows) {
    const budget = (row.limits as { budgetUsd?: number }).budgetUsd ?? 0;
    const mine = counts.filter((c) => c.agentId === row.id);
    const n = (o: string) => mine.find((c) => c.outcome === o)?.n ?? 0;
    const last = mine.reduce<number | null>((m, c) => Math.max(m ?? 0, new Date(c.last).getTime()), null);
    const calls = positions
      .filter((p) => byEvm.get(p.agent ?? "") === row.id)
      .sort((a, b) => a.atMs - b.atMs);
    let pnl = 0;
    let peak = 0;
    let drawdown = 0;
    let resolved = 0;
    let won = 0;
    const result = new Map<number, number>();
    const daily = new Array<number>(7).fill(0);
    for (const p of calls) {
      const stake = Number(p.stake) / USDC;
      let r: number | null = null;
      if (p.status === "paid" || p.status === "claimable") r = Number(p.payout) / USDC - stake;
      else if (p.status === "sold") r = Number(p.paid ?? 0n) / USDC - stake;
      else if (p.status === "lost") r = -stake;
      else if (p.status === "refunded") r = 0;
      if (r === null) continue;
      resolved += 1;
      if (r > 0) won += 1;
      result.set(p.id, r > 0 ? 1 : 0);
      pnl += r;
      peak = Math.max(peak, pnl);
      drawdown = Math.max(drawdown, peak - pnl);
      const dayAgo = Math.floor((nowMs - p.atMs) / 86_400_000);
      if (dayAgo < 7) for (let d = 6 - dayAgo; d < 7; d += 1) daily[d] = (daily[d] ?? 0) + r;
    }
    const graded = chances
      .filter((c) => c.agentId === row.id && c.chance !== null && c.positionId !== null)
      .map((c) => ({ chance: c.chance as number, won: result.get(Number(c.positionId)) }))
      .filter((c): c is { chance: number; won: number } => c.won !== undefined);
    const decisions = mine.reduce((sum, c) => sum + c.n, 0);
    out.set(row.id, {
      decisions,
      acted: n("act"),
      held: n("hold"),
      blocked: n("blocked"),
      asked: n("asked"),
      calls: calls.length,
      resolved,
      won,
      pnlUsd: pnl,
      returnPct: budget > 0 ? pnl / budget : null,
      brier: graded.length ? graded.reduce((s, g) => s + (g.chance - g.won) ** 2, 0) / graded.length : null,
      maxDrawdownUsd: drawdown,
      winRate: resolved ? won / resolved : null,
      lastActiveMs: last ?? (row.settings as { lastCheckMs?: number }).lastCheckMs ?? null,
      thinkingUsd: mine.reduce((s, c) => s + Number(c.thinking), 0),
      spark: daily,
      ranked: decisions >= SEASON.minDecisionsToRank,
      measure: measures.get(row.id) ?? null,
    });
  }
  return out;
}

export interface BoardRow {
  rank: number | null;
  agent: AgentView;
  stats: AgentStats;
}

/** The board for a kind: ranked by return, then calibration, drawdown, win rate, decisions; ties share a rank. */
/** Every listed agent on a network, by name, for the search palette: no stats, no keys. */
export async function readAgentIndex(
  net: Network,
): Promise<{ id: string; name: string; kind: AgentKind; isHouse: boolean }[]> {
  const rows = await db()
    .select({
      id: schema.agents.id,
      name: schema.agents.name,
      kind: schema.agents.kind,
      isHouse: schema.agents.isHouse,
    })
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.net, net),
        inArray(schema.agents.state, ["active", "paused", "stopped"]),
        isNull(schema.agents.deletedAt),
      ),
    )
    .orderBy(schema.agents.name);
  return rows
    .filter((r) => r.kind !== "house")
    .map((r) => ({ id: r.id, name: r.name, kind: r.kind as AgentKind, isHouse: r.isHouse }));
}

export async function readBoard(
  net: Network,
  kind: AgentKind,
  window: BoardWindow,
  season: number | null = null,
): Promise<BoardRow[]> {
  const rows = await db()
    .select()
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.net, net),
        eq(schema.agents.kind, kind),
        inArray(schema.agents.state, ["active", "paused", "stopped"]),
        isNull(schema.agents.deletedAt),
      ),
    );
  const stats = await statsFor(rows, window, season);
  const list = rows.map((row) => ({ agent: toView(row), stats: stats.get(row.id) as AgentStats }));
  // A News trader ranks by return, then calibration, drawdown, win rate; a DeFi job by its own measure (D12).
  const job =
    kind === "smart_dca" ||
    kind === "order_manager" ||
    kind === "liquidation_guardian" ||
    kind === "treasury";
  const key = (s: AgentStats) =>
    job
      ? [s.ranked ? 0 : 1, -(s.measure?.value ?? -1), -(s.measure?.samples ?? 0), -s.decisions]
      : [
          s.ranked ? 0 : 1,
          -(s.returnPct ?? 0),
          s.brier ?? 1,
          s.maxDrawdownUsd,
          -(s.winRate ?? 0),
          -s.decisions,
        ];
  list.sort((a, b) => {
    const x = key(a.stats);
    const y = key(b.stats);
    for (let i = 0; i < x.length; i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
    return a.agent.name.localeCompare(b.agent.name);
  });
  let rank = 0;
  let prev: string | null = null;
  return list.map((entry, i) => {
    if (!entry.stats.ranked) return { ...entry, rank: null };
    const tie = job
      ? `${entry.stats.measure?.value?.toFixed(6)}:${entry.stats.measure?.samples}`
      : `${entry.stats.returnPct?.toFixed(6)}:${entry.stats.brier?.toFixed(6)}`;
    if (tie !== prev) rank = i + 1;
    prev = tie;
    return { ...entry, rank };
  });
}

/** The owner's agents on a network (any state but deleted), newest first. */
export async function readMine(net: Network, owner: string): Promise<BoardRow[]> {
  const rows = await db()
    .select()
    .from(schema.agents)
    .where(
      and(eq(schema.agents.net, net), eq(schema.agents.ownerAccount, owner), isNull(schema.agents.deletedAt)),
    )
    .orderBy(desc(schema.agents.createdAt));
  const stats = await statsFor(rows, "season");
  return rows.map((row) => ({ rank: null, agent: toView(row), stats: stats.get(row.id) as AgentStats }));
}

export async function countMine(net: Network, owner: string): Promise<number> {
  const [row] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.agents)
    .where(
      and(eq(schema.agents.net, net), eq(schema.agents.ownerAccount, owner), isNull(schema.agents.deletedAt)),
    );
  return row?.n ?? 0;
}

export async function nameTaken(net: Network, name: string, except?: string): Promise<boolean> {
  const rows = await db()
    .select({ id: schema.agents.id })
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.net, net),
        sql`lower(${schema.agents.name}) = lower(${name.trim()})`,
        isNull(schema.agents.deletedAt),
      ),
    );
  return rows.some((r) => r.id !== except);
}

export const MAX_PER_OWNER = AGENT_RULES.maxPerOwner;

export interface DecisionView {
  id: string;
  n: number;
  outcome: "act" | "hold" | "blocked" | "asked";
  action: string;
  why: string;
  market: string | null;
  size: string | null;
  px: string | null;
  chance: number | null;
  /** Each check on its record: the limit, the value, pass or fail. */
  checks: { name: string; limit: string; value: string; pass: boolean }[];
  /** The prices it read, with the oracle's own millisecond. */
  feeds: { src: string; price: string; ms: number }[];
  model: string | null;
  thinkingUsd: number | null;
  decisionSeq: number | null;
  executionSeq: number | null;
  executionState: string | null;
  executionTxId: string | null;
  recordHash: string;
  prevHash: string | null;
  executionHash: string | null;
  memoryHash: string | null;
  roundKey: string | null;
  positionId: string | null;
  grade: Record<string, unknown> | null;
  atMs: number;
}

export function decisionView(d: typeof schema.decisions.$inferSelect): DecisionView {
  const inputs = d.inputs as { market?: string | null; size?: string | null; px?: string | null };
  const stored = (d.checks ?? {}) as { list?: DecisionView["checks"]; feeds?: DecisionView["feeds"] };
  return {
    id: d.id,
    n: d.n,
    outcome: d.outcome as DecisionView["outcome"],
    action: d.action,
    why: d.reason,
    market: inputs.market ?? null,
    size: inputs.size ?? null,
    px: inputs.px ?? null,
    chance: d.chance,
    checks: stored.list ?? [],
    feeds: stored.feeds ?? [],
    model: d.model,
    thinkingUsd: d.thinkingUsd === null ? null : Number(d.thinkingUsd),
    decisionSeq: d.decisionSeq,
    executionSeq: d.executionSeq,
    executionState: d.executionState,
    executionTxId: d.executionTxId,
    recordHash: d.recordHash,
    prevHash: d.prevHash,
    executionHash: d.executionHash,
    memoryHash: d.memoryHash,
    roundKey: d.roundKey,
    positionId: d.positionId,
    grade: d.grade ?? null,
    atMs: d.createdAt.getTime(),
  };
}

/** A page of an agent's decisions, newest first, before decision number `before`. */
export async function readDecisions(
  agentId: string,
  opts: { before?: number; outcome?: DecisionView["outcome"]; limit?: number },
): Promise<DecisionView[]> {
  const rows = await db()
    .select()
    .from(schema.decisions)
    .where(
      and(
        eq(schema.decisions.agentId, agentId),
        opts.before ? lt(schema.decisions.n, opts.before) : undefined,
        opts.outcome ? eq(schema.decisions.outcome, opts.outcome) : undefined,
      ),
    )
    .orderBy(desc(schema.decisions.n))
    .limit(opts.limit ?? 50);
  return rows.map(decisionView);
}

export interface DecisionDetail extends DecisionView {
  inputs: Record<string, unknown>;
  sentTxs: string[];
  calls: {
    purpose: string;
    model: string;
    effort: string | null;
    costUsd: number;
    tokens: number;
    ms: number;
  }[];
  prevN: number | null;
  nextN: number | null;
}

/**
 * The inputs exactly as the record's `inputs` hash covers them: the row also keeps the record's market, size and
 * price beside them for the lists, which the hash never included.
 */
function hashedInputs(stored: unknown): Record<string, unknown> {
  const { market: _m, size: _s, px: _p, ...rest } = (stored ?? {}) as Record<string, unknown>;
  return rest;
}

/** One decision by its agent and number, with its model calls and its neighbours. */
export async function readDecision(agentId: string, n: number): Promise<DecisionDetail | null> {
  const database = db();
  const [row] = await database
    .select()
    .from(schema.decisions)
    .where(and(eq(schema.decisions.agentId, agentId), eq(schema.decisions.n, n)));
  if (!row) return null;
  const [calls, [prev], [next]] = await Promise.all([
    database.select().from(schema.modelCalls).where(eq(schema.modelCalls.decisionId, row.id)),
    database
      .select({ n: schema.decisions.n })
      .from(schema.decisions)
      .where(and(eq(schema.decisions.agentId, agentId), lt(schema.decisions.n, n)))
      .orderBy(desc(schema.decisions.n))
      .limit(1),
    database
      .select({ n: schema.decisions.n })
      .from(schema.decisions)
      .where(and(eq(schema.decisions.agentId, agentId), sql`${schema.decisions.n} > ${n}`))
      .orderBy(schema.decisions.n)
      .limit(1),
  ]);
  return {
    ...decisionView(row),
    inputs: hashedInputs(row.inputs),
    sentTxs: row.sentTxs,
    calls: calls.map((c) => ({
      purpose: c.purpose,
      model: c.model,
      effort: c.effort,
      costUsd: Number(c.costUsd),
      tokens: c.inputTokens + c.outputTokens,
      ms: c.ms,
    })),
    prevN: prev?.n ?? null,
    nextN: next?.n ?? null,
  };
}

export interface MemoryItem {
  id: string;
  kind: "knows" | "saw" | "learned";
  text: string;
  source: string;
  decisionId: string | null;
  disputed: boolean;
  atMs: number;
}

export async function readMemory(agentId: string): Promise<MemoryItem[]> {
  const rows = await db()
    .select()
    .from(schema.agentMemory)
    .where(and(eq(schema.agentMemory.agentId, agentId), isNull(schema.agentMemory.forgottenAt)))
    .orderBy(desc(schema.agentMemory.createdAt))
    .limit(200);
  const saw = rows.filter((r) => r.kind === "saw").slice(0, 50);
  return [...rows.filter((r) => r.kind !== "saw"), ...saw].map((r) => ({
    id: r.id,
    kind: r.kind,
    text: r.text,
    source: r.source,
    decisionId: r.decisionId,
    disputed: r.disputed,
    atMs: r.createdAt.getTime(),
  }));
}

export interface AskView {
  id: string;
  agentId: string;
  agentName: string;
  summary: string;
  state: string;
  expiresAtMs: number;
  decidedOn: string | null;
  decisionId: string;
  atMs: number;
}

/** Asks for these agents: waiting ones, and the last day's answered or expired ones (they edit themselves). */
export async function readAsks(agentIds: readonly string[]): Promise<AskView[]> {
  if (agentIds.length === 0) return [];
  const rows = await db()
    .select({ ask: schema.agentAsks, name: schema.agents.name })
    .from(schema.agentAsks)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.agentAsks.agentId))
    .where(
      and(
        inArray(schema.agentAsks.agentId, [...agentIds]),
        gte(schema.agentAsks.createdAt, new Date(Date.now() - 86_400_000)),
      ),
    )
    .orderBy(desc(schema.agentAsks.createdAt))
    .limit(50);
  return rows.map(({ ask, name }) => ({
    id: ask.id,
    agentId: ask.agentId,
    agentName: name,
    summary: ask.summary,
    state: ask.state,
    expiresAtMs: ask.expiresAt.getTime(),
    decidedOn: ask.decidedOn,
    decisionId: ask.decisionId,
    atMs: ask.createdAt.getTime(),
  }));
}

export interface AgentCall {
  id: number;
  asset: string;
  cadence: string;
  startMs: number;
  endMs: number;
  lane: string;
  side: "up" | "down";
  stakeUsd: number;
  payoutUsd: number;
  paidUsd: number | null;
  status: string;
  roundStatus: string;
  upWon: boolean | null;
  enteredTx: string;
  paidTx: string | null;
  atMs: number;
}

/** The calls an agent made for its owner, newest first, with their round (the Calls tab). */
export async function readAgentCalls(net: Network, evm: string, limit = 60): Promise<AgentCall[]> {
  const rows = await db()
    .select({ p: schema.positions, r: schema.rounds })
    .from(schema.positions)
    .innerJoin(
      schema.rounds,
      and(
        eq(schema.rounds.net, schema.positions.net),
        eq(schema.rounds.version, schema.positions.version),
        eq(schema.rounds.idx, schema.positions.roundIdx),
      ),
    )
    .where(and(eq(schema.positions.net, net), eq(schema.positions.agent, evm.toLowerCase())))
    .orderBy(desc(schema.positions.enteredAtMs))
    .limit(limit);
  return rows.map(({ p, r }) => ({
    id: p.id,
    asset: r.asset,
    cadence: r.cadence,
    startMs: r.startMs,
    endMs: r.endMs,
    lane: p.lane,
    side: p.side as "up" | "down",
    stakeUsd: Number(p.stake) / USDC,
    payoutUsd: Number(p.payout) / USDC,
    paidUsd: p.paidAmount === null ? null : Number(p.paidAmount) / USDC,
    status: p.status,
    roundStatus: r.status,
    upWon: r.upWon,
    enteredTx: p.enteredTx,
    paidTx: p.paidTx,
    atMs: p.enteredAtMs,
  }));
}

export interface ThinkingPaid {
  day: string;
  usd: number;
  hbar: number;
  tx: string | null;
  state: string;
}

/** Its thinking paid to the House, day by day (R55): the measured model cost, the HBAR sent and the transaction. */
export async function readThinkingPaid(agentId: string, limit = 14): Promise<ThinkingPaid[]> {
  const rows = await db()
    .select()
    .from(schema.thinkingPayments)
    .where(eq(schema.thinkingPayments.agentId, agentId))
    .orderBy(desc(schema.thinkingPayments.day))
    .limit(limit);
  return rows.map((r) => ({
    day: r.day,
    usd: Number(r.usd),
    hbar: Number(r.tinybars) / 1e8,
    tx: r.transactionId,
    state: r.state,
  }));
}

export interface LiveAgent {
  agent: AgentView;
  last: DecisionView | null;
}

/**
 * The live agents on a network with each one's newest decision, most recent first: the landing's "Agents calling now".
 * One pass: `DISTINCT ON` keeps each agent's highest decision number.
 */
export async function readLiveAgents(net: Network, limit = 6): Promise<LiveAgent[]> {
  const rows = await db()
    .select()
    .from(schema.agents)
    .where(
      and(eq(schema.agents.net, net), eq(schema.agents.state, "active"), isNull(schema.agents.deletedAt)),
    );
  if (rows.length === 0) return [];
  const newest = await db()
    .selectDistinctOn([schema.decisions.agentId])
    .from(schema.decisions)
    .where(
      inArray(
        schema.decisions.agentId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(schema.decisions.agentId, desc(schema.decisions.n));
  const byAgent = new Map(newest.map((d) => [d.agentId, decisionView(d)]));
  return rows
    .map((row) => ({ agent: toView(row), last: byAgent.get(row.id) ?? null }))
    .sort((a, b) => (b.last?.atMs ?? 0) - (a.last?.atMs ?? 0))
    .slice(0, limit);
}
