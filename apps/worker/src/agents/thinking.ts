import { Hbar, HbarUnit, type PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";
import { type EntityId, type Network, OUR_ACCOUNTS } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { agentClient } from "./identity";
import type { MarketView } from "./market-view";
import { agentKeyOf } from "./provision";

/** Days looked back for an unpaid day (an agent paused or out of HBAR pays once it can). */
const LOOKBACK_DAYS = 7;
const TINYBARS = 100_000_000;

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Each agent pays for its own thinking (R55, D28): once a UTC day is over, its measured model cost that day goes from
 * its own account to the House in HBAR at the oracle's price, with a memo naming the day. The model bill itself is
 * paid off-chain; this makes every agent's thinking a cost on Hedera that anyone can check against its decisions.
 */
export class ThinkingPayer {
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
      await this.pay();
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      console.error(`[thinking:${this.network}]`, this.lastError);
    } finally {
      this.busy = false;
    }
  }

  private async pay(): Promise<void> {
    const house = OUR_ACCOUNTS[this.network].house;
    if (!house) return;
    const nowMs = Date.now();
    const today = utcDay(nowMs);
    const from = new Date(`${utcDay(nowMs - LOOKBACK_DAYS * 86_400_000)}T00:00:00Z`);
    const dayOf = sql<string>`to_char(${schema.modelCalls.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
    const owed = await this.db
      .select({
        agentId: schema.modelCalls.agentId,
        day: dayOf,
        usd: sql<string>`sum(${schema.modelCalls.costUsd})`,
      })
      .from(schema.modelCalls)
      .where(
        and(
          eq(schema.modelCalls.net, this.network),
          gte(schema.modelCalls.createdAt, from),
          lt(schema.modelCalls.createdAt, new Date(`${today}T00:00:00Z`)),
          sql`${schema.modelCalls.agentId} is not null`,
        ),
      )
      .groupBy(schema.modelCalls.agentId, dayOf);
    if (owed.length === 0) return;
    const paid = await this.db
      .select({ agentId: schema.thinkingPayments.agentId, day: schema.thinkingPayments.day })
      .from(schema.thinkingPayments)
      .where(eq(schema.thinkingPayments.state, "done"));
    const done = new Set(paid.map((p) => `${p.agentId}:${p.day}`));
    const due = owed.filter((o) => o.agentId && Number(o.usd) > 0 && !done.has(`${o.agentId}:${o.day}`));
    if (due.length === 0) return;
    const [hbar] = await this.view.assets(nowMs, ["HBAR"]);
    if (!hbar || !(hbar.price > 0)) throw new Error("no HBAR price to pay thinking with");
    const agents = await this.db
      .select()
      .from(schema.agents)
      .where(
        and(
          inArray(
            schema.agents.id,
            due.map((d) => d.agentId as string),
          ),
          isNull(schema.agents.deletedAt),
        ),
      );
    for (const d of due) {
      const row = agents.find((a) => a.id === d.agentId);
      if (!row?.accountId || !row.keyCiphertext) continue;
      const usd = Number(d.usd);
      const tinybars = Math.max(1, Math.ceil((usd / hbar.price) * TINYBARS));
      const where = and(eq(schema.thinkingPayments.agentId, row.id), eq(schema.thinkingPayments.day, d.day));
      await this.db
        .insert(schema.thinkingPayments)
        .values({
          agentId: row.id,
          day: d.day,
          usd: usd.toFixed(6),
          tinybars: String(tinybars),
          state: "sending",
        })
        .onConflictDoUpdate({
          target: [schema.thinkingPayments.agentId, schema.thinkingPayments.day],
          set: { usd: usd.toFixed(6), tinybars: String(tinybars), state: "sending" },
        });
      const key: PrivateKey = agentKeyOf(row);
      const client = agentClient(this.network, row.accountId as EntityId, key);
      try {
        const tx = await new TransferTransaction()
          .addHbarTransfer(row.accountId, Hbar.from(-tinybars, HbarUnit.Tinybar))
          .addHbarTransfer(house, Hbar.from(tinybars, HbarUnit.Tinybar))
          .setTransactionMemo(`kakehiki thinking ${d.day} $${usd.toFixed(4)}`)
          .freezeWith(client)
          .sign(key);
        const response = await tx.execute(client);
        await response.getReceipt(client);
        await this.db
          .update(schema.thinkingPayments)
          .set({ state: "done", transactionId: response.transactionId.toString() })
          .where(where);
        console.log(
          `[thinking:${this.network}] ${row.name} paid ${d.day}: $${usd.toFixed(4)} as ${tinybars} tinybars`,
        );
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        await this.db
          .update(schema.thinkingPayments)
          .set({ state: `failed: ${why.slice(0, 120)}` })
          .where(where);
        this.lastError = `${row.name}: ${why}`;
      } finally {
        client.close();
      }
    }
  }
}
