import {
  currentDeployment,
  DAY_MS,
  dayStartMs,
  type EntityId,
  LEDGER_FIRST_DAY,
  LEDGER_SETTLE_MS,
  ledgerFields,
  ledgerRecord,
  type Network,
  OUR_ACCOUNTS,
  utcDay,
} from "@kakehiki/core";
import { type Db, ledgerInputs, ledgerPost } from "@kakehiki/db";
import { accountCreatedMs, houseLedgerDay } from "@kakehiki/hedera";
import type { Journal } from "../agents/journal";

/** Finished days looked back over on each pass, for a day missed while the worker was down. */
const LOOK_BACK_DAYS = 7;

/**
 * Posts each finished UTC day of the House's books to the House agent's own topic (R58), in the same chain as its
 * decisions, once the day has settled (`LEDGER_SETTLE_MS` after midnight). The record is built by the same function
 * as the House page's Ledger tab and carries the hash of the day's call rows, so anyone can check the table against
 * it. A day already on the topic is never posted again; a day missed is posted on the next pass.
 */
export class LedgerPoster {
  lastError: string | null = null;
  lastPosted: string | null = null;
  private running = false;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly house: EntityId,
    private readonly journal: Journal,
  ) {}

  async tick(nowMs = Date.now()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      // Nothing before the House agent's account existed: a week of empty days is no record of anything.
      const createdMs = await accountCreatedMs(this.network, this.house);
      if (createdMs === null) return;
      for (const day of this.dueDays(nowMs, utcDay(createdMs))) {
        if (await ledgerPost(this.db, this.network, this.journal.topicId, day)) continue;
        await this.post(day, nowMs);
      }
      this.lastError = null;
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      console.error(`[ledger:${this.network}]`, this.lastError);
    } finally {
      this.running = false;
    }
  }

  /** Settled days from the week before, oldest first, none before the House kept books or its account existed. */
  private dueDays(nowMs: number, accountDay: string): string[] {
    const days: string[] = [];
    for (let back = LOOK_BACK_DAYS; back >= 1; back -= 1) {
      const day = utcDay(nowMs - back * DAY_MS);
      if (day < LEDGER_FIRST_DAY || day < accountDay) continue;
      if (nowMs < dayStartMs(day) + DAY_MS + LEDGER_SETTLE_MS) continue;
      days.push(day);
    }
    return days;
  }

  private async post(day: string, nowMs: number): Promise<void> {
    const deployment = currentDeployment(this.network);
    if (!deployment) return;
    const ourIds = OUR_ACCOUNTS[this.network].all;
    const fromMs = dayStartMs(day);
    const { post: _post, ...inputs } = await ledgerInputs(
      this.db,
      this.network,
      deployment.version,
      this.house,
      this.journal.topicId,
      ourIds,
      fromMs,
      fromMs + DAY_MS,
      day,
    );
    const ledger = await houseLedgerDay({
      net: this.network,
      day,
      nowMs,
      house: this.house,
      topic: this.journal.topicId,
      ourIds,
      ...inputs,
    });
    if (!ledger.final) return;
    const fields = await ledgerFields(ledger, this.house, Date.now());
    const appended = await this.journal.append((prev) => ledgerRecord(fields, prev));
    this.lastPosted = day;
    console.log(
      `[ledger:${this.network}] ${day} posted as #${appended.sequence} on ${this.journal.topicId}: ` +
        `${fields.calls} calls, ${(Number(fields.spent) / 1e8).toFixed(2)} HBAR spent`,
    );
  }
}
