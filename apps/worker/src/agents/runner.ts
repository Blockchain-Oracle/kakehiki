import {
  AccountDeleteTransaction,
  AccountId,
  ContractExecuteTransaction,
  ContractId,
  type PrivateKey,
  type TransactionRecord,
} from "@hiero-ledger/sdk";
import {
  type DecisionContext,
  decideCall,
  findTriggers,
  type Headline,
  type NewsTraderInputs,
  type Ruling,
  rule,
  type TriggerState,
  type Usage,
  type Verdict,
  worthDeciding,
} from "@kakehiki/agents";
import {
  AGENT_RULES,
  ASSETS,
  type Asset,
  type Autonomy,
  agentPolicyAbi,
  BORROW_RULES,
  CADENCES,
  canonicalJson,
  DCA_RULES,
  type EntityId,
  NETWORK_CONFIG,
  type Network,
  roundBookAbi,
  sha256,
  THINKING_CAP_USD,
  TREASURY_AGENT,
  usd,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { accountInfo, publicClient, tokenAllowance, tokenRelationship } from "@kakehiki/hedera";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { bytesToHex, decodeEventLog, encodeFunctionData, type Hex, hexToBytes } from "viem";
import type { Market } from "../market";
import { type Decided, DecisionLog } from "./decisions";
import { agentClient } from "./identity";
import {
  executeDca,
  executeGuardian,
  executeOrder,
  guardianStillNeeded,
  type JobKit,
  runDca,
  runGuardian,
  runOrders,
} from "./jobs";
import { Journal } from "./journal";
import type { MarketView } from "./market-view";
import { agentKeyOf } from "./provision";
import { runTreasury } from "./treasury-job";

type AgentRow = typeof schema.agents.$inferSelect;

const USDC = 1e6;
const GAS_MARGIN = 125n;
/** A call that the relay says reverts is sent with this, so the refusal is on chain and in the record. */
const REFUSED_GAS = 200_000;
/** The entry's limit: the held price plus 2¢ (D53), as a minimum payout. */
const PRICE_SLACK = 0.02;

interface Live {
  row: AgentRow;
  key: PrivateKey;
  journal: Journal;
  log: DecisionLog;
  busy: boolean;
}

export interface AgentSettings {
  inputs?: NewsTraderInputs;
  bio?: string;
  trigger?: TriggerState;
  lastCheckMs?: number;
  quietChecks?: number;
  checkNowAt?: number;
  lastBlocked?: Record<string, string>;
  /** Set when its owner resumes it: lost calls in a row are counted from here. */
  streakResetAt?: number;
  /** Set by the owner's Forget all; the runner writes "Memory cleared by owner" once for each. */
  memoryClearedAt?: number;
  memoryClearedLogged?: number;
  /** Set by Delete: its last record, then its HBAR back to its owner and its account deleted. */
  deleteAt?: number;
  deleteLogged?: boolean;
  stoppedWhy?: string | null;
  deleteReceipt?: { tx: string; hbar: string; atMs: number } | null;
}

export interface AgentLimits {
  perTradeUsd: number;
  perDayUsd: number;
  budgetUsd: number;
  assets: Asset[];
  cadences: ("5m" | "15m")[];
  expiresDay: number;
  askAboveUsd?: number | null;
  stopAfterLosses?: number | null;
}

/** Notified when an agent asks its owner (web push, the bell). */
export type AskListener = (ask: {
  agentId: string;
  name: string;
  owner: string;
  net: Network;
  summary: string;
  askId: string;
}) => void;

/**
 * Runs every active agent on a network (F14): wakes each about once a minute (or at once on Check now), and for a
 * News trader runs code triggers, the cheap check, the decision, the gate, the decision record on its own topic,
 * then the call from its own account, then the execution record. Holds and blocks are written too, with why.
 */
/** The kinds the runner wakes; the rest wait for their stage. */
const RUNNABLE = new Set(["news_trader", "smart_dca", "order_manager", "liquidation_guardian", "treasury"]);

export class AgentRunner {
  lastError: string | null = null;
  private live = new Map<string, Live>();
  private ticking = false;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly market: Market,
    private readonly view: MarketView,
    private readonly onAsk: AskListener = () => {},
  ) {}

  get health() {
    return { agents: this.live.size, lastError: this.lastError };
  }

  close(): void {
    for (const l of this.live.values()) l.journal.close();
  }

  /** What Smart DCA and the Order manager borrow: the same bookkeeping the News trader uses. */
  private get jobKit(): JobKit {
    return {
      db: this.db,
      network: this.network,
      patch: (id, p) => this.patch(id, p as Partial<AgentSettings>),
      finishDecision: (...a) => this.finishDecision(...a),
      saw: (...a) => this.saw(...a),
      memory: (id) => this.memory(id),
      thinkingToday: (id) => this.thinkingToday(id),
      ask: (a) => this.ask(a.row, a.decisionId, a.action, a.summary, new Date(a.expiresMs)),
    };
  }

  /** An ask to its owner (the bell, web push), for any kind. */
  private async ask(
    row: AgentRow,
    decisionId: string,
    action: Record<string, unknown>,
    summary: string,
    expiresAt: Date,
  ): Promise<void> {
    const [ask] = await this.db
      .insert(schema.agentAsks)
      .values({
        net: this.network,
        agentId: row.id,
        decisionId,
        action,
        summary,
        state: "waiting",
        expiresAt,
      })
      .returning({ id: schema.agentAsks.id });
    if (ask)
      this.onAsk({
        agentId: row.id,
        name: row.name,
        owner: row.ownerAccount,
        net: this.network,
        summary,
        askId: ask.id,
      });
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const rows = await this.db
        .select()
        .from(schema.agents)
        .where(
          and(
            eq(schema.agents.net, this.network),
            inArray(schema.agents.state, ["active", "paused", "stopped"]),
            isNull(schema.agents.deletedAt),
          ),
        );
      const nowMs = Date.now();
      for (const row of rows) {
        if (!RUNNABLE.has(row.kind)) continue;
        const s = row.settings as AgentSettings;
        if (row.state === "stopped" && !s.deleteAt) continue;
        if (!row.accountId || !row.decisionTopicId) {
          if (s.deleteAt) await this.markDeleted(row, null);
          continue;
        }
        const live = await this.attach(row);
        live.row = row;
        if (live.busy) continue;
        if ((s.memoryClearedAt ?? 0) > (s.memoryClearedLogged ?? 0) || s.deleteAt) {
          live.busy = true;
          await this.upkeep(live)
            .catch((error: unknown) => {
              this.lastError = `${row.name}: ${error instanceof Error ? error.message : String(error)}`;
              console.error(`[agents:${this.network}] upkeep`, this.lastError);
            })
            .finally(() => {
              live.busy = false;
            });
          continue;
        }
        // A guardian checks its loan every 30 s: every oracle move is caught within one.
        const every =
          row.kind === "liquidation_guardian"
            ? BORROW_RULES.checkEveryS
            : row.kind === "treasury"
              ? TREASURY_AGENT.checkEveryS
              : AGENT_RULES.checkEveryS;
        const due =
          (s.checkNowAt ?? 0) > (s.lastCheckMs ?? 0) || nowMs - (s.lastCheckMs ?? 0) >= every * 1000;
        if (row.state !== "active" || !due || live.busy) continue;
        live.busy = true;
        const asked = (s.checkNowAt ?? 0) > (s.lastCheckMs ?? 0);
        const wake =
          row.kind === "smart_dca"
            ? runDca(this.jobKit, live, asked)
            : row.kind === "order_manager"
              ? runOrders(this.jobKit, live, asked)
              : row.kind === "liquidation_guardian"
                ? runGuardian(this.jobKit, live, asked)
                : row.kind === "treasury"
                  ? runTreasury(this.jobKit, live, asked)
                  : this.run(live, asked);
        void wake
          .catch((error: unknown) => {
            this.lastError = `${row.name}: ${error instanceof Error ? error.message : String(error)}`;
            console.error(`[agents:${this.network}]`, this.lastError);
          })
          .finally(() => {
            live.busy = false;
          });
      }
      await this.expireAsks();
      await this.grade().catch((error: unknown) => {
        this.lastError = `grades: ${error instanceof Error ? error.message : String(error)}`;
      });
    } finally {
      this.ticking = false;
    }
  }

  /** The owner's Forget all and Delete, each written to its topic before it takes effect. */
  private async upkeep(live: Live): Promise<void> {
    const row = live.row;
    const s = row.settings as AgentSettings;
    if ((s.memoryClearedAt ?? 0) > (s.memoryClearedLogged ?? 0)) {
      await live.log.decide({
        outcome: "hold",
        action: "memory_cleared",
        market: null,
        size: null,
        px: null,
        why: "Memory cleared by its owner: what it knew, saw and learned is forgotten from here on",
        checks: [],
        feeds: [],
        inputs: { clearedAtMs: s.memoryClearedAt },
        model: null,
      });
      await this.patch(row.id, { memoryClearedLogged: s.memoryClearedAt });
    }
    if (s.deleteAt) await this.retire(live);
  }

  /**
   * Delete (flows/agents.md §8): its last record says so; calls already open stay its owner's and pay them; its HBAR
   * goes back to its owner as its Hedera account is closed (its own key signs). Its topic and records stay.
   */
  private async retire(live: Live): Promise<void> {
    const row = live.row;
    const s = row.settings as AgentSettings;
    if (!s.deleteLogged) {
      await live.log.decide({
        outcome: "hold",
        action: "delete",
        market: null,
        size: null,
        px: null,
        why: "Deleted by its owner: no new calls; calls already open run to their result and pay its owner; its HBAR goes back to its owner",
        checks: [],
        feeds: [],
        inputs: { deleteAtMs: s.deleteAt },
        model: null,
      });
      await this.patch(row.id, { deleteLogged: true });
    }
    const info = await accountInfo(this.network, row.accountId as EntityId);
    if (!info) {
      await this.markDeleted(row, null);
      return;
    }
    const client = agentClient(this.network, row.accountId as EntityId, live.key);
    try {
      const tx = await new AccountDeleteTransaction()
        .setAccountId(AccountId.fromString(row.accountId as string))
        .setTransferAccountId(AccountId.fromString(row.ownerAccount))
        .freezeWith(client)
        .sign(live.key);
      const response = await tx.execute(client);
      await response.getReceipt(client);
      await this.markDeleted(row, {
        tx: response.transactionId.toString(),
        hbar: (info.tinybars / 1e8).toFixed(8),
        atMs: Date.now(),
      });
    } finally {
      client.close();
    }
  }

  private async markDeleted(row: AgentRow, receipt: AgentSettings["deleteReceipt"]): Promise<void> {
    await this.db
      .update(schema.agents)
      .set({
        state: "deleted",
        deletedAt: new Date(),
        settings: sql`${schema.agents.settings} || ${JSON.stringify({ deleteReceipt: receipt, stoppedWhy: null })}::jsonb`,
      })
      .where(eq(schema.agents.id, row.id));
    const live = this.live.get(row.id);
    live?.journal.close();
    this.live.delete(row.id);
  }

  /**
   * The next-day grade (A5): once a decision's round is settled, what happened against the alternative, its Brier
   * score when it stated a chance (A7), and a lesson in its memory that its next decisions read.
   */
  private async grade(): Promise<void> {
    const pending = await this.db
      .select()
      .from(schema.decisions)
      .where(
        and(
          eq(schema.decisions.net, this.network),
          isNull(schema.decisions.grade),
          sql`${schema.decisions.roundKey} is not null`,
          sql`${schema.decisions.action} like 'call_%'`,
        ),
      )
      .limit(50);
    for (const d of pending) {
      const [asset, cadence, startS] = (d.roundKey as string).split(":");
      const [round] = await this.db
        .select()
        .from(schema.rounds)
        .where(
          and(
            eq(schema.rounds.net, this.network),
            eq(schema.rounds.version, this.market.version),
            eq(schema.rounds.asset, asset as Asset),
            eq(schema.rounds.cadence, cadence as "5m" | "15m"),
            eq(schema.rounds.startMs, Number(startS) * 1000),
          ),
        );
      if (!round || round.status === "open") continue;
      const side = d.action === "call_up" ? "up" : "down";
      const stake = Number((d.inputs as { size?: string }).size ?? 0);
      const price = Number((d.inputs as { px?: string }).px ?? 0);
      const market = `${asset} ${cadence}`;
      let grade: Record<string, unknown>;
      let lesson: string;
      if (round.status === "voided" || round.upWon === null) {
        grade = { result: "Round voided · stake back", voided: true, gradedAtMs: Date.now() };
        lesson = `${market}: the round was voided, so the ${side === "up" ? "Up" : "Down"} call neither won nor lost`;
      } else {
        const won = (side === "up") === round.upWon;
        const wentUp = round.upWon ? "Up" : "Down";
        const pays = price > 0 ? stake / price : 0;
        const pnl = won ? pays - stake : -stake;
        const sent = d.outcome === "act";
        const brier = d.chance === null ? null : (d.chance - (won ? 1 : 0)) ** 2;
        const sure = d.chance === null ? "" : ` at ${Math.round(d.chance * 100)}% sure`;
        const money = `${pnl >= 0 ? "+" : "−"}$${Math.abs(pnl).toFixed(2)}`;
        const result = sent
          ? `${won ? "Won" : "Lost"} · it went ${wentUp} · ${money}`
          : `Would have ${won ? "won" : "lost"} · it went ${wentUp} · ${money} not taken`;
        const alternative = sent
          ? `Holding would have ${won ? `missed $${pnl.toFixed(2)}` : `kept $${stake.toFixed(2)}`}`
          : `${d.outcome === "asked" ? "Approving" : "Calling"} would have ${won ? `made $${pnl.toFixed(2)}` : `lost $${stake.toFixed(2)}`}`;
        grade = { result, won, wentUp, pnlUsd: pnl, sent, alternative, brier, gradedAtMs: Date.now() };
        lesson = `${market}: I ${sent ? "called" : "wanted to call"} ${side === "up" ? "Up" : "Down"}${sure} and it went ${wentUp} (${won ? "right" : "wrong"}${brier === null ? "" : `, Brier ${brier.toFixed(2)}`})${won ? "" : "; weigh that setup lower next time"}`;
      }
      await this.db.update(schema.decisions).set({ grade }).where(eq(schema.decisions.id, d.id));
      await this.db.insert(schema.agentMemory).values({
        agentId: d.agentId,
        kind: "learned",
        text: lesson.slice(0, 240),
        source: "grade",
        decisionId: d.id,
      });
    }
  }

  private async attach(row: AgentRow): Promise<Live> {
    const known = this.live.get(row.id);
    if (known) return known;
    const key = agentKeyOf(row);
    const operator = {
      network: this.network,
      accountId: row.accountId as EntityId,
      privateKey: `0x${key.toStringRaw()}` as Hex,
    };
    const journal = new Journal(this.db, operator, row.decisionTopicId as EntityId);
    await journal.flush().catch(() => {});
    const log = new DecisionLog(this.db, journal, row.id, row.accountId as EntityId, this.network);
    await log.reconcile().catch(() => {});
    const live: Live = { row, key, journal, log, busy: false };
    this.live.set(row.id, live);
    return live;
  }

  private async patch(id: string, patch: Partial<AgentSettings>): Promise<void> {
    await this.db
      .update(schema.agents)
      .set({ settings: sql`${schema.agents.settings} || ${JSON.stringify(patch)}::jsonb` })
      .where(eq(schema.agents.id, id));
  }

  /** Thinking spent today: this agent's and every agent's (D23 caps). */
  private async thinkingToday(agentId: string): Promise<{ mine: number; all: number }> {
    const day = new Date(new Date().toISOString().slice(0, 10));
    const [mine] = await this.db
      .select({ usd: sql<string>`coalesce(sum(${schema.modelCalls.costUsd}), 0)` })
      .from(schema.modelCalls)
      .where(and(eq(schema.modelCalls.agentId, agentId), gte(schema.modelCalls.createdAt, day)));
    const [all] = await this.db
      .select({ usd: sql<string>`coalesce(sum(${schema.modelCalls.costUsd}), 0)` })
      .from(schema.modelCalls)
      .where(gte(schema.modelCalls.createdAt, day));
    return { mine: Number(mine?.usd ?? 0), all: Number(all?.usd ?? 0) };
  }

  private async logCall(
    agentId: string,
    purpose: string,
    u: Usage,
    decisionId: string | null,
  ): Promise<void> {
    await this.db.insert(schema.modelCalls).values({
      net: this.network,
      agentId,
      decisionId,
      purpose,
      model: u.model,
      effort: u.effort,
      inputTokens: u.inputTokens,
      cachedTokens: u.cachedTokens,
      outputTokens: u.outputTokens,
      costUsd: u.costUsd.toFixed(6),
      ms: u.ms,
    });
  }

  /** Its memory as the model sees it; the snapshot's hash goes on every decision (`mem`). */
  private async memory(agentId: string): Promise<DecisionContext["memory"]> {
    const rows = await this.db
      .select()
      .from(schema.agentMemory)
      .where(
        and(
          eq(schema.agentMemory.agentId, agentId),
          isNull(schema.agentMemory.forgottenAt),
          eq(schema.agentMemory.disputed, false),
        ),
      )
      .orderBy(desc(schema.agentMemory.createdAt))
      .limit(80);
    const pick = (kind: string, n: number) =>
      rows
        .filter((r) => r.kind === kind)
        .slice(0, n)
        .map((r) => r.text);
    return {
      knows: pick("knows", AGENT_RULES.memoryShown.knows),
      saw: pick("saw", AGENT_RULES.memoryShown.saw),
      learned: pick("learned", AGENT_RULES.memoryShown.learned),
    };
  }

  /** Builds what one decision is made on, from Hedera, the oracle, the book and the news. */
  async context(
    row: AgentRow,
    nowMs: number,
    triggersFor: (
      assets: DecisionContext["assets"],
      headlines: Headline[],
    ) => { triggers: DecisionContext["triggers"]; fresh: Headline[] },
  ): Promise<{ ctx: DecisionContext; floatHbar: number; houseHolding: boolean }> {
    const s = row.settings as AgentSettings;
    const limits = row.limits as unknown as AgentLimits;
    const inputs = s.inputs as NewsTraderInputs;
    const config = NETWORK_CONFIG[this.network];
    const [status, assets, series, news, memory, account] = await Promise.all([
      this.view.status(),
      this.view.assets(nowMs, inputs.assets),
      this.view.series(
        nowMs,
        inputs.assets.filter((a) => limits.assets.includes(a)),
        inputs.cadences.filter((c) => limits.cadences.includes(c)),
      ),
      this.db
        .select()
        .from(schema.newsItems)
        .where(gte(schema.newsItems.publishedAt, new Date(nowMs - 3 * 3_600_000)))
        .orderBy(desc(schema.newsItems.publishedAt))
        .limit(150),
      this.memory(row.id),
      accountInfo(this.network, row.accountId as EntityId),
    ]);
    const headlines: Headline[] = news.map((n) => ({
      id: n.id,
      source: n.source as Headline["source"],
      title: n.title,
      link: n.link,
      publishedMs: n.publishedAt.getTime(),
      assets: n.assets as Asset[],
    }));
    const { triggers, fresh } = triggersFor(assets, headlines);
    const ownerEvm = row.ownerEvm as Hex;
    const agentEvm = row.evmAddress as Hex;
    const vaultId = this.market.contracts.HouseVault.id as EntityId;
    const [policy, allowance, usdcRel, called, lossStreak] = await Promise.all([
      publicClient(this.network).readContract({
        address: this.market.contracts.AgentPolicy.address as Hex,
        abi: agentPolicyAbi,
        functionName: "policies",
        args: [ownerEvm, agentEvm],
      }) as Promise<readonly [bigint, bigint, bigint, number, number, number, number]>,
      tokenAllowance(this.network, row.ownerAccount as EntityId, vaultId, config.usdc).catch(() => 0),
      tokenRelationship(this.network, row.ownerAccount as EntityId, config.usdc).catch(() => null),
      this.db
        .select({ roundKey: schema.decisions.roundKey })
        .from(schema.decisions)
        .where(
          and(
            eq(schema.decisions.agentId, row.id),
            eq(schema.decisions.outcome, "act"),
            gte(schema.decisions.createdAt, new Date(nowMs - 3_600_000)),
          ),
        ),
      this.lossStreak(row),
    ]);
    const [perTrade, perDay, spentToday, day] = policy;
    const today = Math.floor(nowMs / 86_400_000);
    const calledKeys = new Set(called.map((c) => c.roundKey));
    const vaultLimits = status?.vault?.limits;
    const ctx: DecisionContext = {
      nowMs,
      agent: {
        name: row.name,
        persona: inputs.persona,
        instructions: inputs.instructions,
        autonomy: row.autonomy as Autonomy,
      },
      assets,
      series: series.map((x) => ({
        ...x,
        calledAlready: calledKeys.has(`${x.asset}:${x.cadence}:${x.startS}`),
      })),
      headlines: fresh,
      limits: {
        perTradeUsd: Number(perTrade) / USDC,
        perDayUsd: Number(perDay) / USDC,
        spentTodayUsd: day === today ? Number(spentToday) / USDC : 0,
        minStakeUsd: vaultLimits ? Number(vaultLimits.minStake) / USDC : 0.3,
        houseTradeCapUsd: vaultLimits ? Number(vaultLimits.perTrade) / USDC : 0,
        ownerUsdc: (usdcRel?.balance ?? 0) / USDC,
        ownerAllowance: allowance / USDC,
        askAboveUsd: limits.askAboveUsd ?? null,
        stopAfterLosses: limits.stopAfterLosses ?? null,
        lossStreak,
      },
      memory,
      triggers,
    };
    return {
      ctx,
      floatHbar: (account?.tinybars ?? 0) / 1e8,
      houseHolding: Boolean(status?.vault?.houseHold || status?.vault?.paused),
    };
  }

  /** Its graded calls, newest first, since its owner last resumed it: how many lost before the last win. */
  private async lossStreak(row: AgentRow): Promise<number> {
    const s = row.settings as AgentSettings;
    const graded = await this.db
      .select({ grade: schema.decisions.grade })
      .from(schema.decisions)
      .where(
        and(
          eq(schema.decisions.agentId, row.id),
          eq(schema.decisions.outcome, "act"),
          sql`${schema.decisions.grade} is not null`,
          gte(schema.decisions.createdAt, new Date(s.streakResetAt ?? 0)),
        ),
      )
      .orderBy(desc(schema.decisions.createdAt))
      .limit(60);
    let streak = 0;
    for (const g of graded) {
      const grade = g.grade as { won?: boolean; voided?: boolean };
      if (grade.voided) continue;
      if (grade.won) break;
      streak += 1;
    }
    return streak;
  }

  /** One wake: quiet, or a decision written before anything is sent. */
  async run(live: Live, ownerAsked: boolean): Promise<void> {
    const row = live.row;
    const nowMs = Date.now();
    const s = row.settings as AgentSettings;
    const inputs = s.inputs as NewsTraderInputs;
    const state: TriggerState = s.trigger ?? { seenHeadlines: [], priceAtDecision: {} };
    const { ctx, floatHbar, houseHolding } = await this.context(row, nowMs, (assets, headlines) => {
      const found = findTriggers(nowMs, inputs, assets, headlines, state);
      // A first wake has nothing to compare: it records where prices stand and reads what is fresh.
      if (Object.keys(state.priceAtDecision).length === 0 && found.triggers.length === 0 && !ownerAsked)
        return found;
      return found;
    });
    if (ownerAsked) ctx.triggers.unshift({ kind: "owner" });
    const remember = (): TriggerState => ({
      seenHeadlines: [...new Set([...ctx.headlines.map((h) => h.id), ...state.seenHeadlines])].slice(0, 400),
      priceAtDecision: Object.fromEntries(ctx.assets.map((a) => [a.asset, a.price])),
    });
    if (Object.keys(state.priceAtDecision).length === 0 && !ownerAsked) {
      await this.patch(row.id, {
        trigger: remember(),
        lastCheckMs: nowMs,
        quietChecks: (s.quietChecks ?? 0) + 1,
      });
      return;
    }
    if (ctx.triggers.length === 0) {
      await this.patch(row.id, { lastCheckMs: nowMs, quietChecks: (s.quietChecks ?? 0) + 1 });
      return;
    }

    const memHash = await sha256(canonicalJson(ctx.memory));
    const newsHash = await sha256(
      canonicalJson(ctx.headlines.map((h) => ({ s: h.source, t: h.title, l: h.link, ms: h.publishedMs }))),
    );
    const thinking = await this.thinkingToday(row.id);
    const feeds = ctx.assets.map((a) => ({ src: a.asset, price: String(a.price), ms: a.ms }));
    const baseInputs = { ctx, triggers: ctx.triggers };

    // The thinking budget is spent: blocked without a model call (written once a day per cause).
    if (
      thinking.mine >= THINKING_CAP_USD.perAgentPerDay ||
      thinking.all >= THINKING_CAP_USD.allAgentsPerDay
    ) {
      const day = new Date(nowMs).toISOString().slice(0, 10);
      if (s.lastBlocked?.["agent-brain-budget"] !== day) {
        await live.log.decide({
          outcome: "blocked",
          action: "hold",
          market: null,
          size: null,
          px: null,
          why: `Thinking budget used today ($${thinking.mine.toFixed(3)} of $${THINKING_CAP_USD.perAgentPerDay}); back at 00:00 UTC`,
          checks: [
            {
              name: "thinking budget",
              limit: `$${THINKING_CAP_USD.perAgentPerDay}`,
              value: `$${thinking.mine.toFixed(3)}`,
              pass: false,
            },
          ],
          feeds,
          inputs: { ...baseInputs, condition: "agent-brain-budget" },
          model: null,
          mem: memHash,
          news: newsHash,
          chance: null,
          effort: null,
        });
        await this.patch(row.id, { lastBlocked: { ...(s.lastBlocked ?? {}), "agent-brain-budget": day } });
      }
      await this.patch(row.id, { trigger: remember(), lastCheckMs: nowMs });
      return;
    }

    const usages: { purpose: string; usage: Usage }[] = [];
    if (!ownerAsked) {
      const triage = await worthDeciding(ctx);
      usages.push({ purpose: "check", usage: triage.usage });
      if (!triage.worth) {
        const decided = await live.log.decide({
          outcome: "hold",
          action: "hold",
          market: null,
          size: null,
          px: null,
          why: triage.reason || "Nothing here clears the edge",
          checks: [],
          feeds,
          inputs: { ...baseInputs, triage },
          model: triage.usage.model,
          effort: triage.usage.effort,
          mem: memHash,
          news: newsHash,
          chance: null,
        });
        await this.finishDecision(row.id, decided.id, usages, null, null);
        await this.saw(row.id, decided.id, `Held: ${triage.reason}`.slice(0, 200));
        await this.patch(row.id, { trigger: remember(), lastCheckMs: nowMs });
        return;
      }
    }
    const made = await decideCall(ctx);
    usages.push({ purpose: "decide", usage: made.usage });
    const verdict: Verdict = made.verdict;
    const ruling = rule(ctx, verdict, { floatHbar, houseHolding });
    const call = ruling.call;
    const market = call
      ? `${call.asset} ${call.cadence} ${call.side === "up" ? "Up" : "Down"}`
      : verdict.asset
        ? `${verdict.asset} ${verdict.cadence ?? ""}`.trim()
        : null;
    const decided = await live.log.decide({
      outcome: ruling.outcome,
      action: call ? `call_${call.side}` : "hold",
      market,
      size: call ? call.stakeUsd.toFixed(2) : null,
      px: call ? call.price.toFixed(4) : null,
      why: ruling.why,
      checks: ruling.checks.map(({ enforcer: _e, ...c }) => c),
      feeds,
      inputs: {
        ...baseInputs,
        verdict,
        condition: ruling.condition,
        enforcers: ruling.checks.map((c) => c.enforcer),
      },
      model: made.usage.model,
      effort: made.usage.effort,
      mem: memHash,
      news: newsHash,
      chance: verdict.chance,
    });
    const roundKey = call ? `${call.asset}:${call.cadence}:${call.startS}` : null;
    await this.finishDecision(row.id, decided.id, usages, verdict.chance, roundKey);
    await this.patch(row.id, { trigger: remember(), lastCheckMs: nowMs });
    await this.saw(
      row.id,
      decided.id,
      `${ruling.outcome === "act" ? "Called" : ruling.outcome === "asked" ? "Asked to call" : ruling.outcome === "blocked" ? "Blocked from" : "Held on"} ${market ?? "the rounds"}${call ? ` at ${call.price.toFixed(3)} for $${call.stakeUsd.toFixed(2)}` : ""} (chance ${verdict.chance.toFixed(2)}): ${ruling.why}`.slice(
        0,
        220,
      ),
    );

    // Its owner's "stop after N losses in a row": stopped until they resume it, so it stops spending on thinking too.
    if (ruling.condition === "agent-loss-streak")
      await this.db
        .update(schema.agents)
        .set({
          state: "stopped",
          settings: sql`${schema.agents.settings} || ${JSON.stringify({ stoppedWhy: "agent-loss-streak" })}::jsonb`,
        })
        .where(eq(schema.agents.id, row.id));
    if (ruling.outcome === "act" && call) await this.execute(live, decided, call);
    if (ruling.outcome === "asked" && call) {
      const summary = `call ${call.asset} ${call.cadence} ${call.side === "up" ? "Up" : "Down"} · $${call.stakeUsd.toFixed(2)} at ${call.price.toFixed(3)}`;
      await this.ask(
        row,
        decided.id,
        { ...call, roundKey },
        summary,
        new Date(Math.min(nowMs + AGENT_RULES.askTtlS * 1000, (call.startS - 15) * 1000)),
      );
    }
  }

  private async finishDecision(
    agentId: string,
    decisionId: string,
    usages: { purpose: string; usage: Usage }[],
    chance: number | null,
    roundKey: string | null,
  ) {
    for (const u of usages) await this.logCall(agentId, u.purpose, u.usage, decisionId);
    const total = usages.reduce((sum, u) => sum + u.usage.costUsd, 0);
    await this.db
      .update(schema.decisions)
      .set({ thinkingUsd: total.toFixed(6), chance, roundKey })
      .where(eq(schema.decisions.id, decisionId));
  }

  private async saw(agentId: string, decisionId: string, text: string): Promise<void> {
    await this.db
      .insert(schema.agentMemory)
      .values({ agentId, kind: "saw", text, source: "gate", decisionId });
  }

  /** Calls the round from the agent's own account (`enterFor`, its owner's money within AgentPolicy). */
  async execute(live: Live, decided: Decided, call: NonNullable<Ruling["call"]>): Promise<void> {
    const row = live.row;
    const book = this.market.contracts.RoundBook;
    const stake = usd(call.stakeUsd);
    const minPayout =
      (stake * 1_000_000n) / BigInt(Math.round(Math.min(call.price + PRICE_SLACK, 0.99) * 1_000_000));
    const args = [
      row.ownerEvm as Hex,
      ASSETS.indexOf(call.asset),
      BigInt(CADENCES[call.cadence]),
      BigInt(call.startS),
      call.side === "up",
      stake,
      minPayout,
    ] as const;
    const data = encodeFunctionData({ abi: roundBookAbi, functionName: "enterFor", args });
    let gas = REFUSED_GAS;
    try {
      gas = Number(
        ((await publicClient(this.network).estimateGas({
          account: row.evmAddress as Hex,
          to: book.address as Hex,
          data,
        })) *
          GAS_MARGIN) /
          100n,
      );
    } catch {
      // The relay says it would revert: sent anyway with a small limit, so the contract's refusal is on Hedera.
    }
    const client = agentClient(this.network, row.accountId as EntityId, live.key);
    try {
      const tx = new ContractExecuteTransaction()
        .setContractId(ContractId.fromString(book.id))
        .setGas(gas)
        .setFunctionParameters(hexToBytes(data))
        .freezeWith(client);
      await tx.sign(live.key);
      const hash = bytesToHex((await tx.getTransactionHash()).slice(0, 32));
      await live.log.sent(decided, hash);
      let record: TransactionRecord;
      try {
        const response = await tx.execute(client);
        record = await response.getRecordQuery().setValidateReceiptStatus(false).execute(client);
      } catch (error) {
        live.log.interrupted(decided);
        throw error;
      }
      const result = record.contractFunctionResult;
      const status = record.receipt.status.toString();
      const fee = (Number(record.transactionFee.toTinybars().toString()) / 1e8).toFixed(6);
      let fill =
        status === "SUCCESS" ? "entered" : `refused: ${result?.errorMessage?.slice(0, 120) ?? status}`;
      let positionId: string | null = null;
      for (const log of result?.logs ?? []) {
        try {
          const [first, ...rest] = log.topics.map((t) => bytesToHex(t));
          if (!first) continue;
          const decoded = decodeEventLog({
            abi: roundBookAbi,
            data: bytesToHex(log.data),
            topics: [first, ...rest],
          }) as { eventName: string; args: Record<string, bigint> };
          if (decoded.eventName === "Entered") {
            positionId = decoded.args.position?.toString() ?? null;
            const pays = Number(decoded.args.payout ?? 0n) / USDC;
            const price = Number(decoded.args.price ?? 0n) / 1e18;
            fill = `position #${positionId}: $${call.stakeUsd.toFixed(2)} at ${price.toFixed(4)}, pays $${pays.toFixed(2)}`;
          }
        } catch {
          // another contract's log (the vault's, the policy's)
        }
      }
      await live.log.executed(decided, {
        status: status === "SUCCESS" ? "done" : "refused",
        tx: hash,
        fee,
        fill,
      });
      if (positionId)
        await this.db.update(schema.decisions).set({ positionId }).where(eq(schema.decisions.id, decided.id));
    } finally {
      client.close();
    }
  }

  /** An ask its owner approved: the agent sends it now if the round is still open, under a new decision record. */
  async approve(askId: string, surface: string): Promise<{ ok: boolean; reason: string }> {
    const [ask] = await this.db.select().from(schema.agentAsks).where(eq(schema.agentAsks.id, askId));
    if (ask?.state !== "approved") return { ok: false, reason: "not approved" };
    const live = this.live.get(ask.agentId);
    if (!live) return { ok: false, reason: "agent not running" };
    if ("kind" in (ask.action as object)) return this.approveJob(live, ask, surface);
    const call = ask.action as unknown as NonNullable<Ruling["call"]> & { roundKey: string };
    if (Date.now() / 1000 > call.startS - 15) {
      await this.db.update(schema.agentAsks).set({ state: "expired" }).where(eq(schema.agentAsks.id, askId));
      return { ok: false, reason: "the round closed" };
    }
    const decided = await live.log.decide({
      outcome: "act",
      action: `call_${call.side}`,
      market: `${call.asset} ${call.cadence} ${call.side === "up" ? "Up" : "Down"}`,
      size: call.stakeUsd.toFixed(2),
      px: call.price.toFixed(4),
      why: `Approved by its owner on ${surface}: ${ask.summary}`.slice(0, 200),
      checks: [{ name: "owner approved", limit: "yes", value: "yes", pass: true }],
      feeds: [],
      inputs: { askId, approvedOn: surface, from: ask.decisionId },
      model: null,
    });
    await this.db
      .update(schema.decisions)
      .set({ roundKey: call.roundKey })
      .where(eq(schema.decisions.id, decided.id));
    await this.db
      .update(schema.agentAsks)
      .set({ state: "sent", resultDecisionId: decided.id })
      .where(eq(schema.agentAsks.id, askId));
    await this.execute(live, decided, call);
    return { ok: true, reason: "sent" };
  }

  /** A Smart DCA buy or skip, or an order action, its owner approved: sent now if its period still holds. */
  private async approveJob(
    live: Live,
    ask: typeof schema.agentAsks.$inferSelect,
    surface: string,
  ): Promise<{ ok: boolean; reason: string }> {
    const a = ask.action as Record<string, unknown> & { kind: string };
    const expire = async (reason: string) => {
      await this.db.update(schema.agentAsks).set({ state: "expired" }).where(eq(schema.agentAsks.id, ask.id));
      return { ok: false, reason };
    };
    const record = async (action: string, market: string, size: string | null, px: string | null) => {
      const decided = await live.log.decide({
        outcome: "act",
        action,
        market,
        size,
        px,
        why: `Approved by its owner on ${surface}: ${ask.summary}`.slice(0, 200),
        checks: [{ name: "owner approved", limit: "yes", value: "yes", pass: true }],
        feeds: [],
        inputs: { askId: ask.id, approvedOn: surface, from: ask.decisionId },
        model: null,
      });
      await this.db
        .update(schema.agentAsks)
        .set({ state: "sent", resultDecisionId: decided.id })
        .where(eq(schema.agentAsks.id, ask.id));
      return decided;
    };
    if (a.kind === "dca_buy" || a.kind === "dca_skip") {
      // Past the grace the Hedera schedule has bought the base size: the owner's yes came too late.
      if (Date.now() / 1000 > Number(a.due) + DCA_RULES.graceS - 30)
        return expire("the period's buy window closed");
      const units = BigInt(String(a.units));
      const decided = await record(
        a.kind,
        "HBAR/USDC",
        a.kind === "dca_buy" ? (Number(units) / USDC).toFixed(2) : null,
        null,
      );
      await executeDca(this.jobKit, live, decided, {
        kind: a.kind,
        planId: Number(a.planId),
        units,
        mul: Number(a.mul),
        reason: String(a.reason),
      });
      return { ok: true, reason: "sent" };
    }
    if (a.kind === "guardian") {
      // The loan may have recovered (or the guard ended) while the owner read the ask.
      const still = await guardianStillNeeded(this.network, live.row);
      if (!still.ok) return expire(still.reason);
      const kind = a.option === "top_up" ? "top_up" : "repay";
      const decided = await record(
        kind === "repay" ? "guardian_repay" : "guardian_top_up",
        "HBAR/USDC loan · Morpho",
        kind === "repay" ? (Number(a.usdUnits) / USDC).toFixed(2) : null,
        null,
      );
      await executeGuardian(this.jobKit, live, decided, {
        kind,
        usdUnits: String(a.usdUnits),
        whbarUnits: String(a.whbarUnits),
      });
      return { ok: true, reason: "sent" };
    }
    if (a.kind === "orders") {
      const intent = a.intent as Parameters<typeof executeOrder>[3];
      const decided = await record(
        `order_${intent.kind}`,
        `HBAR/USDC ${intent.side} · order vault`,
        intent.kind === "place" ? intent.sizeUsd.toFixed(2) : null,
        intent.kind === "cancel" ? null : intent.limit.toFixed(6),
      );
      await executeOrder(this.jobKit, live, decided, intent);
      return { ok: true, reason: "sent" };
    }
    return expire(`unknown ask ${a.kind}`);
  }

  private async expireAsks(): Promise<void> {
    const now = new Date();
    await this.db
      .update(schema.agentAsks)
      .set({ state: "expired", decidedAt: now })
      .where(
        and(
          eq(schema.agentAsks.net, this.network),
          eq(schema.agentAsks.state, "waiting"),
          sql`${schema.agentAsks.expiresAt} < ${now}`,
        ),
      );
    const approved = await this.db
      .select({ id: schema.agentAsks.id, decidedOn: schema.agentAsks.decidedOn })
      .from(schema.agentAsks)
      .where(and(eq(schema.agentAsks.net, this.network), eq(schema.agentAsks.state, "approved")));
    for (const a of approved)
      await this.approve(a.id, a.decidedOn ?? "web").catch((e: unknown) => (this.lastError = String(e)));
  }
}
