/**
 * The Activity reconciler (flows/00-shared-money-flow.md, server shape §3): on boot and every 15 s, each action still
 * open on this network (`sending`, `accepted`, `unknown`) that nobody has touched for a while is looked up on the
 * mirror node and settled. A page that closed mid-send leaves its row here; the next tick says what became of it.
 * The reading is the same one the page and the web server use (`outcomeOf`), so a lagging mirror leaves the row
 * `unknown`, never "safe to send again".
 */
import { type EntityId, type Network, validStartOf } from "@kakehiki/core";
import { type ActivityRow, type Db, staleOpenActivity, updateOpenActivity } from "@kakehiki/db";
import { type EvmCall, outcomeOf, settlement } from "@kakehiki/hedera";

/** A row nobody has touched for this long is looked up (a result settles it at once). */
const QUIET_S = 10;
/** The page waits this long for a result itself; only after it is a row with no result marked `unknown`. */
const UNKNOWN_AFTER_S = 30;

export interface ReconcilerHealth {
  lastRunMs: number | null;
  settled: number;
  open: number;
  lastError: string | null;
}

/** When the action was sent: the wallet's answer, else the ID's valid start, else when it was written down. */
function sentAt(row: ActivityRow): number {
  const recorded = row.detail.sentAt;
  if (typeof recorded === "number") return recorded;
  const fromId = row.txId ? validStartOf(row.txId) : null;
  return fromId ?? row.createdAt.getTime() / 1000;
}

export class Reconciler {
  readonly health: ReconcilerHealth = { lastRunMs: null, settled: 0, open: 0, lastError: null };

  constructor(
    private readonly db: Db,
    private readonly network: Network,
  ) {}

  async tick(): Promise<void> {
    try {
      const rows = await staleOpenActivity(this.db, this.network, QUIET_S);
      this.health.open = rows.length;
      for (const row of rows) await this.settle(row);
      this.health.lastError = null;
    } catch (error) {
      this.health.lastError = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      this.health.lastRunMs = Date.now();
    }
  }

  private async settle(row: ActivityRow): Promise<void> {
    const outcome = await outcomeOf(this.network, {
      account: row.account as EntityId,
      txId: row.txId,
      sentAt: sentAt(row),
      evm: (row.detail.evm as EvmCall | undefined) ?? null,
    });
    const verdict = settlement(outcome);
    if (verdict.state === "unknown") {
      // Still unknown: touch the row only when it changes, so the quiet window keeps it in the next tick's batch.
      if (row.state === "unknown" && verdict.txId === row.txId) return;
      if (Date.now() - row.updatedAt.getTime() < UNKNOWN_AFTER_S * 1000) return;
    }
    await updateOpenActivity(this.db, row.clientRef, {
      state: verdict.state,
      txId: verdict.txId ?? row.txId,
      failure: verdict.failure,
    });
    if (verdict.state !== "unknown") {
      this.health.settled++;
      console.log(
        `[reconciler:${this.network}] ${row.action} ${row.clientRef} → ${verdict.state}` +
          `${verdict.failure ? ` (${verdict.failure})` : ""}${verdict.txId ? ` · ${verdict.txId}` : ""}`,
      );
    }
  }
}
