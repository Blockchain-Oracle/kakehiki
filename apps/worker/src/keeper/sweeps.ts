import type { Client } from "@hiero-ledger/sdk";
import { MARKET, roundBookAbi } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { publicClient, scheduleContractCall, sdkClient } from "@kakehiki/hedera";
import { and, desc, eq, sql } from "drizzle-orm";
import { encodeFunctionData } from "viem";
import type { Market, Role } from "../market";

const HOUR_S = 3600;
/** Runs just after the last void deadline in its hour has passed. */
const AFTER_HOUR_S = 30;
/** Rounds and positions one scheduled call handles: ≈ 27k + 18.4k gas per winner (spike.md #15), well inside. */
const SWEEP_BUDGET = 25n;
const SWEEP_GAS = 2_000_000;
/** A schedule that ran this long ago and left the bucket unfinished gets a successor. */
const RECHECK_AFTER_MS = 3 * 60_000;
const NEXT_ATTEMPT_IN_S = 60;

/**
 * The void backstop (D25, D40): for every hour whose bucket holds an unfinished round, one Hedera schedule of
 * `RoundBook.sweep(hour, budget)`, created as soon as the hour's first round appears, so it runs even if this worker
 * is down by then. A bucket still unfinished after its schedule ran gets another attempt. Paid by the House.
 */
export class SweepScheduler {
  private readonly client: Client;
  private busy = false;
  lastError: { atMs: number; message: string } | null = null;

  constructor(
    private readonly db: Db,
    private readonly market: Market,
    private readonly role: Role,
  ) {
    this.client = sdkClient(role);
  }

  close(): void {
    this.client.close();
  }

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      for (const hour of await this.hoursWithWork()) await this.ensure(hour, now);
      this.lastError = null;
    } catch (error) {
      this.lastError = { atMs: Date.now(), message: error instanceof Error ? error.message : String(error) };
      console.error(`[sweeps:${this.market.network}]`, this.lastError.message);
    } finally {
      this.busy = false;
    }
  }

  /** RoundBook puts a round in the bucket of `(start + cadence + VOID_AFTER_S) / 1 h`. */
  private async hoursWithWork(): Promise<number[]> {
    const { rounds } = schema;
    const rows = await this.db
      .selectDistinct({
        hour: sql<number>`floor((${rounds.endMs} / 1000 + ${MARKET.voidAfterS}) / ${HOUR_S})::int`,
      })
      .from(rounds)
      .where(
        and(
          eq(rounds.net, this.market.network),
          eq(rounds.version, this.market.version),
          eq(rounds.paidDone, false),
        ),
      );
    return rows.map((r) => Number(r.hour));
  }

  private async ensure(hour: number, now: number): Promise<void> {
    const { sweepSchedules } = schema;
    const [last] = await this.db
      .select()
      .from(sweepSchedules)
      .where(
        and(
          eq(sweepSchedules.net, this.market.network),
          eq(sweepSchedules.version, this.market.version),
          eq(sweepSchedules.hour, hour),
        ),
      )
      .orderBy(desc(sweepSchedules.attempt))
      .limit(1);

    const firstRun = ((hour + 1) * HOUR_S + AFTER_HOUR_S) * 1000;
    if (!last) {
      await this.create(hour, 1, Math.max(firstRun, now + NEXT_ATTEMPT_IN_S * 1000));
      return;
    }
    if (now < last.runsAtMs + RECHECK_AFTER_MS) return;
    if (await this.bucketDone(hour)) return;
    await this.create(hour, last.attempt + 1, now + NEXT_ATTEMPT_IN_S * 1000);
  }

  private async bucketDone(hour: number): Promise<boolean> {
    const client = publicClient(this.market.network);
    const address = this.market.contracts.RoundBook.address;
    const [list, cursor] = await Promise.all([
      client.readContract({ address, abi: roundBookAbi, functionName: "bucket", args: [BigInt(hour)] }),
      client.readContract({ address, abi: roundBookAbi, functionName: "bucketCursor", args: [BigInt(hour)] }),
    ]);
    return cursor >= BigInt(list.length);
  }

  private async create(hour: number, attempt: number, runsAtMs: number): Promise<void> {
    const runAtS = Math.ceil(runsAtMs / 1000);
    const scheduled = await scheduleContractCall(this.client, {
      contractId: this.market.contracts.RoundBook.id,
      data: encodeFunctionData({
        abi: roundBookAbi,
        functionName: "sweep",
        args: [BigInt(hour), SWEEP_BUDGET],
      }),
      gas: SWEEP_GAS,
      runAtS,
      memo: `kakehiki ${this.market.version} sweep hour ${hour} #${attempt}`,
    });
    await this.db
      .insert(schema.sweepSchedules)
      .values({
        net: this.market.network,
        version: this.market.version,
        hour,
        attempt,
        scheduleId: scheduled.scheduleId,
        runsAtMs: runAtS * 1000,
        createdTx: scheduled.transactionId,
      })
      .onConflictDoNothing();
    await this.db
      .insert(schema.activity)
      .values({
        net: this.market.network,
        clientRef: `${this.market.network}:${scheduled.transactionId}`,
        account: this.role.accountId,
        actor: "house",
        surface: "worker",
        action: "schedule_sweep",
        state: "done",
        txId: scheduled.transactionId,
        token: "HBAR",
        amount: scheduled.feeTinybar,
        objectRef: `hour:${hour}:${attempt}`,
        detail: { scheduleId: scheduled.scheduleId, runsAt: new Date(runAtS * 1000).toISOString() },
      })
      .onConflictDoNothing();
    console.log(
      `[sweeps:${this.market.network}] hour ${hour} attempt ${attempt}: schedule ${scheduled.scheduleId} runs ` +
        `${new Date(runAtS * 1000).toISOString()}`,
    );
  }
}
