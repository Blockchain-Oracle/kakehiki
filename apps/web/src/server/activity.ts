import { type EntityId, type Network, validStartOf } from "@kakehiki/core";
import { type ActivityRow, updateOpenActivity } from "@kakehiki/db";
import { type EvmCall, outcomeOf, settlement } from "@kakehiki/hedera/outcome";
import type { ActivityView } from "@/flow/activity-api";
import { db } from "./db";

export function activityView(row: ActivityRow): ActivityView {
  return {
    clientRef: row.clientRef,
    action: row.action,
    actor: row.actor,
    surface: row.surface,
    state: row.state,
    txId: row.txId,
    token: row.token,
    amount: row.amount?.toString() ?? null,
    failure: row.failure,
    to: typeof row.detail.to === "string" ? row.detail.to : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const CHECK_FOR_MS = 8_000;
const CHECK_EVERY_MS = 1_500;

/**
 * Reads the mirror node for an open row, for a few seconds while it trails consensus, and writes a result when there is
 * one (the same reading as the worker's reconciler). Without one the row stays as it is: only the reconciler marks a
 * row `unknown`, once the page's own wait is over.
 */
export async function settleRow(row: ActivityRow): Promise<ActivityRow> {
  const sentAt =
    typeof row.detail.sentAt === "number"
      ? row.detail.sentAt
      : ((row.txId ? validStartOf(row.txId) : null) ?? row.createdAt.getTime() / 1000);
  const sent = {
    account: row.account as EntityId,
    txId: row.txId,
    sentAt,
    evm: (row.detail.evm as EvmCall | undefined) ?? null,
  };
  const deadline = Date.now() + CHECK_FOR_MS;
  for (;;) {
    const verdict = settlement(await outcomeOf(row.net as Network, sent));
    if (verdict.state !== "unknown") {
      return (
        (await updateOpenActivity(db(), row.clientRef, {
          state: verdict.state,
          txId: verdict.txId ?? row.txId,
          failure: verdict.failure,
        })) ?? row
      );
    }
    if (Date.now() > deadline) return row;
    await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
  }
}
