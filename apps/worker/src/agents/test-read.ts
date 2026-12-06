import { type DecisionContext, decideCall, findTriggers, type Headline, rule } from "@kakehiki/agents";
import { AGENT_FLOAT, agentDraftSchema, type EntityId, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { tokenRelationship } from "@kakehiki/hedera";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { testJobRead } from "./jobs";
import type { MarketView } from "./market-view";
import { testTreasuryRead } from "./treasury-job";

const USDC = 1e6;
/** A test read nobody picked up in this long is failed rather than left spinning. */
const STALE_MS = 3 * 60_000;
/** Test reads a day across all owners, on top of the agents' own thinking cap (they cost about half a cent each). */
const PER_DAY = 300;

/**
 * Runs the Create agent stepper's Test read (flows/agents.md §1, step 6): one decision on live data with the draft's
 * inputs, persona and limits, exactly as the runner would make it (the book's prices, the oracle's, the fresh
 * headlines, the model's verdict, the gate's checks), but with nothing written to Hedera and nothing sent.
 */
export class TestReads {
  lastError: string | null = null;
  private busy = false;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly view: MarketView,
  ) {}

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.db
        .update(schema.agentTestReads)
        .set({ state: "failed", error: "It took too long: try again" })
        .where(
          and(
            eq(schema.agentTestReads.net, this.network),
            inArray(schema.agentTestReads.state, ["waiting", "running"]),
            sql`${schema.agentTestReads.createdAt} < ${new Date(Date.now() - STALE_MS)}`,
          ),
        );
      const [next] = await this.db
        .select()
        .from(schema.agentTestReads)
        .where(and(eq(schema.agentTestReads.net, this.network), eq(schema.agentTestReads.state, "waiting")))
        .orderBy(asc(schema.agentTestReads.createdAt))
        .limit(1);
      if (!next) return;
      const claimed = await this.db
        .update(schema.agentTestReads)
        .set({ state: "running" })
        .where(and(eq(schema.agentTestReads.id, next.id), eq(schema.agentTestReads.state, "waiting")))
        .returning({ id: schema.agentTestReads.id });
      if (claimed.length === 0) return;
      try {
        const { result, costUsd } = await this.run(next.owner, next.draft);
        await this.db
          .update(schema.agentTestReads)
          .set({ state: "done", result, costUsd: costUsd.toFixed(6) })
          .where(eq(schema.agentTestReads.id, next.id));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.lastError = message;
        await this.db
          .update(schema.agentTestReads)
          .set({ state: "failed", error: message.slice(0, 300) })
          .where(eq(schema.agentTestReads.id, next.id));
      }
    } finally {
      this.busy = false;
    }
  }

  private async run(
    owner: string,
    rawDraft: unknown,
  ): Promise<{ result: Record<string, unknown>; costUsd: number }> {
    const draft = agentDraftSchema.parse(rawDraft);
    const day = new Date(new Date().toISOString().slice(0, 10));
    const [today] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.agentTestReads)
      .where(and(eq(schema.agentTestReads.state, "done"), gte(schema.agentTestReads.createdAt, day)));
    if ((today?.n ?? 0) >= PER_DAY) throw new Error("agent-brain-budget: today's test reads are used up");
    if (draft.kind === "treasury" && draft.treasury)
      return testTreasuryRead(this.db, this.network, draft, draft.treasury, owner as EntityId);
    if (draft.kind !== "news_trader") return testJobRead(this.db, this.network, draft, owner as EntityId);

    const nowMs = Date.now();
    const inputs = { ...draft.inputs, persona: draft.persona, instructions: draft.instructions };
    const [status, assets, series, news, usdc] = await Promise.all([
      this.view.status(),
      this.view.assets(nowMs, inputs.assets),
      this.view.series(nowMs, inputs.assets, inputs.cadences),
      this.db
        .select()
        .from(schema.newsItems)
        .where(gte(schema.newsItems.publishedAt, new Date(nowMs - 3 * 3_600_000)))
        .orderBy(desc(schema.newsItems.publishedAt))
        .limit(150),
      tokenRelationship(this.network, owner as EntityId, NETWORK_CONFIG[this.network].usdc).catch(() => null),
    ]);
    const headlines: Headline[] = news
      .filter((n) => (inputs.sources as string[]).includes(n.source))
      .map((n) => ({
        id: n.id,
        source: n.source as Headline["source"],
        title: n.title,
        link: n.link,
        publishedMs: n.publishedAt.getTime(),
        assets: n.assets as Headline["assets"],
      }));
    const { triggers, fresh } = findTriggers(nowMs, inputs, assets, headlines, {
      seenHeadlines: [],
      priceAtDecision: {},
    });
    const vault = status?.vault;
    const ctx: DecisionContext = {
      nowMs,
      agent: {
        name: draft.name,
        persona: draft.persona,
        instructions: draft.instructions,
        autonomy: draft.autonomy,
      },
      assets,
      series: series.map((s) => ({ ...s, calledAlready: false })),
      headlines: fresh,
      limits: {
        perTradeUsd: draft.limits.perTradeUsd,
        perDayUsd: draft.limits.perDayUsd,
        spentTodayUsd: 0,
        askAboveUsd: draft.limits.askAboveUsd ?? null,
        stopAfterLosses: draft.limits.stopAfterLosses ?? null,
        lossStreak: 0,
        minStakeUsd: vault ? Number(vault.limits.minStake) / USDC : 0.3,
        houseTradeCapUsd: vault ? Number(vault.limits.perTrade) / USDC : 0,
        ownerUsdc: (usdc?.balance ?? 0) / USDC,
        // What the owner's allowance will be once they sign at publish: the budget.
        ownerAllowance: draft.limits.budgetUsd,
      },
      memory: { knows: [], saw: [], learned: [] },
      triggers: [{ kind: "owner" }, ...triggers],
    };
    const made = await decideCall(ctx);
    const ruling = rule(ctx, made.verdict, {
      floatHbar: AGENT_FLOAT.startHbar,
      houseHolding: Boolean(vault?.houseHold || vault?.paused),
    });
    return {
      costUsd: made.usage.costUsd,
      result: {
        atMs: nowMs,
        saw: {
          assets,
          series: ctx.series,
          headlines: fresh.map((h) => ({
            id: h.id,
            source: h.source,
            title: h.title,
            link: h.link,
            publishedMs: h.publishedMs,
          })),
          triggers: ctx.triggers,
        },
        verdict: made.verdict,
        ruling,
        usage: made.usage,
      },
    };
  }
}
