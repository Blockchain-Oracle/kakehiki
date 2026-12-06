import { moveWords, type Network, type ProposalMove, PUSH, type TreasuryOwner } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { and, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Pusher } from "./push";

const MIN = 60_000;
const USDC = 1e6;
/** How far back a tick looks for events: a restart within this window still sends what it missed, once. */
const LOOKBACK_MS = 15 * MIN;
/** A person seen on the site this recently gets no result push: the page already shows it. */
const ON_SITE_MS = 2 * MIN;
/** One guardian alert per position per half hour (the guardian may act on several ticks in a fall). */
const GUARDIAN_COOLDOWN_MS = 30 * MIN;
/** The weekly summary goes out on Mondays from 09:00 UTC. */
const WEEKLY_HOUR_UTC = 9;

/**
 * Everything that happened to a person while they weren't looking, as pushes (A1): the asks their agents raise, a
 * guardian acting on (or unable to cover) their loan, an agent blocked by a cause, a treasury proposal waiting for
 * their signature or executed, their calls' results, winnings waiting to be collected, and the week's summary. Each
 * event is read from the database the rest of the worker already writes, and sent once (`Pusher` keys).
 */
export class Away {
  lastError: string | null = null;
  sent = 0;
  private ticking = false;
  private readonly owners = new Map<string, string | null>();

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly pusher: Pusher,
  ) {}

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const nowMs = Date.now();
      for (const step of [
        () => this.asks(nowMs),
        () => this.guardian(nowMs),
        () => this.blocked(nowMs),
        () => this.treasury(nowMs),
        () => this.results(nowMs),
        () => this.winnings(),
        () => this.weekly(nowMs),
      ]) {
        try {
          await step();
        } catch (error) {
          this.lastError = error instanceof Error ? error.message : String(error);
          console.error(`[away:${this.network}]`, error);
        }
      }
    } finally {
      this.ticking = false;
    }
  }

  /** An ask, the moment it is raised (the runner calls this), and again from the tick if that send was missed. */
  async ask(askId: string): Promise<void> {
    const [row] = await this.db
      .select({ ask: schema.agentAsks, agent: schema.agents })
      .from(schema.agentAsks)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.agentAsks.agentId))
      .where(eq(schema.agentAsks.id, askId));
    if (row?.ask.state !== "waiting") return;
    const a = row.ask.action as {
      asset?: string;
      side?: "up" | "down";
      stakeUsd?: number;
      startS?: number;
    };
    const call =
      a.asset && a.side && typeof a.stakeUsd === "number" && typeof a.startS === "number"
        ? { asset: a.asset.toUpperCase(), side: a.side, stakeUsd: a.stakeUsd, startMs: a.startS * 1000 }
        : null;
    this.sent += await this.pusher.send(this.network, row.agent.ownerAccount, "asks", `ask:${askId}`, (d) =>
      PUSH.ask(d, {
        agentId: row.agent.id,
        askId,
        name: row.agent.name,
        call,
        summary: row.ask.summary,
        expiresMs: row.ask.expiresAt.getTime(),
      }),
    );
  }

  private async asks(nowMs: number): Promise<void> {
    const rows = await this.db
      .select({ id: schema.agentAsks.id })
      .from(schema.agentAsks)
      .where(
        and(
          eq(schema.agentAsks.net, this.network),
          eq(schema.agentAsks.state, "waiting"),
          gt(schema.agentAsks.createdAt, new Date(nowMs - LOOKBACK_MS)),
          gt(schema.agentAsks.expiresAt, new Date(nowMs)),
        ),
      );
    for (const r of rows) await this.ask(r.id);
  }

  /** A guardian's decision on a loan: acting (repay or add collateral), or blocked because its budget can't cover it. */
  private async guardian(nowMs: number): Promise<void> {
    const rows = await this.db
      .select({ d: schema.decisions, agent: schema.agents })
      .from(schema.decisions)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.decisions.agentId))
      .where(
        and(
          eq(schema.decisions.net, this.network),
          eq(schema.agents.kind, "liquidation_guardian"),
          inArray(schema.decisions.outcome, ["act", "blocked", "asked"]),
          gt(schema.decisions.createdAt, new Date(nowMs - LOOKBACK_MS)),
        ),
      );
    for (const { d, agent } of rows) {
      const inputs = d.inputs as {
        position?: { health?: number };
        plan?: { pick?: { usd?: number; kind?: string } | null };
      };
      const health = inputs.position?.health;
      if (typeof health !== "number") continue;
      const pick = inputs.plan?.pick;
      const acting =
        d.outcome === "act" && pick && typeof pick.usd === "number"
          ? { verb: pick.kind === "repay" ? ("repaying" as const) : ("adding" as const), usd: pick.usd }
          : null;
      const window = Math.floor(d.createdAt.getTime() / GUARDIAN_COOLDOWN_MS);
      this.sent += await this.pusher.send(
        this.network,
        agent.ownerAccount,
        "guardian",
        `guardian:${agent.id}:${window}`,
        (dev) => PUSH.guardian(dev, { agentId: agent.id, health, acting }),
      );
    }
  }

  /** An agent blocked by a cause (its thinking budget, its spending limit, a loss streak…): once a day per cause. */
  private async blocked(nowMs: number): Promise<void> {
    const rows = await this.db
      .select({ d: schema.decisions, agent: schema.agents })
      .from(schema.decisions)
      .innerJoin(schema.agents, eq(schema.agents.id, schema.decisions.agentId))
      .where(
        and(
          eq(schema.decisions.net, this.network),
          eq(schema.decisions.outcome, "blocked"),
          eq(schema.agents.isHouse, false),
          ne(schema.agents.kind, "liquidation_guardian"),
          gt(schema.decisions.createdAt, new Date(nowMs - LOOKBACK_MS)),
        ),
      );
    for (const { d, agent } of rows) {
      const list = (d.checks as { list?: { name: string; pass: boolean }[] }).list ?? [];
      const failed = list.find((c) => !c.pass)?.name;
      const condition = (d.inputs as { condition?: string }).condition;
      const cause = failed ?? condition?.replace(/-/g, " ") ?? "a check failed";
      const day = d.createdAt.toISOString().slice(0, 10);
      this.sent += await this.pusher.send(
        this.network,
        agent.ownerAccount,
        "blocked",
        `blocked:${agent.id}:${cause}:${day}`,
        (dev) => PUSH.blocked(dev, { agentId: agent.id, name: agent.name, cause, why: d.reason }),
      );
    }
  }

  /** A proposal waiting: each owner who hasn't signed. Executed: every owner. */
  private async treasury(nowMs: number): Promise<void> {
    const rows = await this.db
      .select({ p: schema.treasuryProposals, t: schema.treasuries })
      .from(schema.treasuryProposals)
      .innerJoin(schema.treasuries, eq(schema.treasuries.id, schema.treasuryProposals.treasuryId))
      .where(
        and(
          eq(schema.treasuryProposals.net, this.network),
          gt(schema.treasuryProposals.updatedAt, new Date(nowMs - 24 * 60 * MIN)),
        ),
      );
    for (const { p, t } of rows) {
      const owners = (t.owners as TreasuryOwner[]).map((o) => o.accountId);
      const what = moveWords(p.move as ProposalMove);
      const path = `/treasury/${t.accountId}/${p.scheduleId}`;
      if (p.state === "waiting" && p.expiresAt.getTime() > nowMs) {
        const signed = new Set((p.signers as { accountId: string }[]).map((s) => s.accountId));
        for (const owner of owners) {
          if (signed.has(owner)) continue;
          this.sent += await this.pusher.send(
            this.network,
            owner,
            "treasury",
            `treasury-sign:${p.id}:${owner}`,
            (d) => PUSH.treasurySign(d, { path, proposalId: p.id, what, expiresMs: p.expiresAt.getTime() }),
          );
        }
      }
      if (p.state === "executed" && p.executedAt && p.executedAt.getTime() > nowMs - 60 * MIN) {
        for (const owner of owners)
          this.sent += await this.pusher.send(
            this.network,
            owner,
            "treasury",
            `treasury-done:${p.id}:${owner}`,
            (d) => PUSH.treasuryDone(d, { path, proposalId: p.id, what }),
          );
      }
    }
  }

  /** Each call's result when its round finishes, to an owner who isn't on the site (off unless switched on). */
  private async results(nowMs: number): Promise<void> {
    const rows = await this.db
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
      .where(
        and(
          eq(schema.positions.net, this.network),
          gt(schema.rounds.finishedAtMs, nowMs - LOOKBACK_MS),
          inArray(schema.positions.status, ["paid", "claimable", "lost", "refunded"]),
        ),
      );
    for (const { p, r } of rows) {
      const account = await this.accountOf(p.owner);
      if (!account || (await this.onSite(account, nowMs))) continue;
      const outcome = p.status as "paid" | "claimable" | "lost" | "refunded";
      const units =
        outcome === "lost" ? p.stake : (p.paidAmount ?? (outcome === "refunded" ? p.stake : p.payout));
      this.sent += await this.pusher.send(
        this.network,
        account,
        "results",
        `result:${p.version}:${p.id}`,
        (d) =>
          PUSH.result(d, {
            asset: r.asset,
            cadence: r.cadence,
            startMs: r.startMs,
            upWon: r.status === "voided" ? null : r.upWon,
            outcome,
            amountUsd: Number(units) / USDC,
            roundPath: `/markets/${r.asset.toLowerCase()}/${r.cadence}`,
          }),
      );
    }
  }

  /** Payments the vault kept for an owner (D41): once per round, with the total waiting. */
  private async winnings(): Promise<void> {
    const rows = await this.db
      .select({
        owner: schema.positions.owner,
        version: schema.positions.version,
        roundIdx: schema.positions.roundIdx,
        units: schema.positions.payout,
      })
      .from(schema.positions)
      .where(and(eq(schema.positions.net, this.network), eq(schema.positions.status, "claimable")));
    const byOwner = new Map<string, { units: bigint; rounds: Set<string> }>();
    for (const r of rows) {
      const entry = byOwner.get(r.owner) ?? { units: BigInt(0), rounds: new Set<string>() };
      entry.units += r.units;
      entry.rounds.add(`${r.version}:${r.roundIdx}`);
      byOwner.set(r.owner, entry);
    }
    for (const [owner, w] of byOwner) {
      const account = await this.accountOf(owner);
      if (!account) continue;
      // Keyed by the newest round with a payment waiting: a new win pushes once, collecting one never re-pushes the rest.
      const newest = [...w.rounds].sort((a, b) => Number(b.split(":")[1]) - Number(a.split(":")[1]))[0];
      this.sent += await this.pusher.send(
        this.network,
        account,
        "winnings",
        `winnings:${account}:${newest}`,
        (d) => PUSH.winnings(d, { usd: Number(w.units) / USDC, rounds: w.rounds.size }),
      );
    }
  }

  /** Mondays from 09:00 UTC: each owner's trading agents, their week's return on stakes and their rank. */
  private async weekly(nowMs: number): Promise<void> {
    const now = new Date(nowMs);
    if (now.getUTCDay() !== 1 || now.getUTCHours() < WEEKLY_HOUR_UTC) return;
    const week = now.toISOString().slice(0, 10);
    const since = nowMs - 7 * 24 * 60 * MIN;
    const rows = await this.db
      .select({
        id: schema.agents.id,
        name: schema.agents.name,
        owner: schema.agents.ownerAccount,
        isHouse: schema.agents.isHouse,
        staked: sql<string>`coalesce(sum(${schema.positions.stake}) filter (where ${schema.positions.status} <> 'open'), 0)`,
        back: sql<string>`coalesce(sum(case when ${schema.positions.status} = 'lost' then 0 when ${schema.positions.status} = 'open' then 0 else coalesce(${schema.positions.paidAmount}, ${schema.positions.payout}) end), 0)`,
      })
      .from(schema.agents)
      .leftJoin(
        schema.positions,
        and(
          eq(schema.positions.net, schema.agents.net),
          sql`lower(${schema.positions.agent}) = lower(${schema.agents.evmAddress})`,
          gt(schema.positions.enteredAtMs, since),
        ),
      )
      .where(
        and(
          eq(schema.agents.net, this.network),
          eq(schema.agents.kind, "news_trader"),
          isNull(schema.agents.deletedAt),
        ),
      )
      .groupBy(schema.agents.id);
    const scored = rows.map((r) => {
      const staked = Number(r.staked);
      return { ...r, pct: staked > 0 ? ((Number(r.back) - staked) / staked) * 100 : null };
    });
    const ranked = scored
      .filter((r) => r.pct !== null)
      .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))
      .map((r, i) => [r.id, i + 1] as const);
    const rank = new Map(ranked);
    const byOwner = new Map<string, typeof scored>();
    for (const r of scored) {
      if (r.isHouse) continue;
      byOwner.set(r.owner, [...(byOwner.get(r.owner) ?? []), r]);
    }
    for (const [owner, list] of byOwner) {
      const lines = list
        .sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9))
        .map((r) => ({ name: r.name, pct: r.pct, rank: rank.get(r.id) ?? null }));
      this.sent += await this.pusher.send(this.network, owner, "weekly", `weekly:${week}:${owner}`, (d) =>
        PUSH.weekly(d, { lines }),
      );
    }
  }

  /** Whether the page reported the person on the site within the last two minutes. */
  private async onSite(account: string, nowMs: number): Promise<boolean> {
    const [row] = await this.db
      .select({ at: schema.accounts.lastSeenAt })
      .from(schema.accounts)
      .where(and(eq(schema.accounts.net, this.network), eq(schema.accounts.accountId, account)));
    return !!row && row.at.getTime() > nowMs - ON_SITE_MS;
  }

  /**
   * The Hedera account behind an EVM owner: a long-zero address is the account itself; an alias is looked up in the
   * accounts the app has seen, then among agents' owners. Null when it isn't anyone the app knows (no device to reach).
   */
  private async accountOf(evm: string): Promise<string | null> {
    const key = evm.toLowerCase();
    if (this.owners.has(key)) return this.owners.get(key) ?? null;
    let account: string | null = null;
    if (/^0x0{24}[0-9a-f]{16}$/.test(key)) account = `0.0.${BigInt(`0x${key.slice(26)}`).toString()}`;
    if (!account) {
      const [row] = await this.db
        .select({ id: schema.accounts.accountId })
        .from(schema.accounts)
        .where(
          and(eq(schema.accounts.net, this.network), sql`lower(${schema.accounts.evmAddress}) = ${key}`),
        );
      account = row?.id ?? null;
    }
    if (!account) {
      const [row] = await this.db
        .select({ id: schema.agents.ownerAccount })
        .from(schema.agents)
        .where(and(eq(schema.agents.net, this.network), sql`lower(${schema.agents.ownerEvm}) = ${key}`));
      account = row?.id ?? null;
    }
    this.owners.set(key, account);
    return account;
  }
}
