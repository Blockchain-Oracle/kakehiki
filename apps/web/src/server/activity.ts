import { type EntityId, entityIdToEvmAddress, type Network, validStartOf } from "@kakehiki/core";
import {
  type ActivityRow,
  type ChainActivityRow,
  chainActivity,
  knownActivityTxIds,
  recentActivity,
  schema,
  unfilledRequests,
  updateOpenActivity,
} from "@kakehiki/db";
import { accountInfo } from "@kakehiki/hedera";
import { type EvmCall, outcomeOf, settlement } from "@kakehiki/hedera/outcome";
import { and, eq, inArray, or } from "drizzle-orm";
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
    round: null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A call or payment as the chain has it, in Activity's shape; the page names its round in the reader's own zone. */
function chainView(row: ChainActivityRow): ActivityView {
  const at = new Date(row.atMs).toISOString();
  return {
    clientRef: `chain:${row.key}`,
    action: row.action,
    actor: row.actor,
    surface: "chain",
    state: row.state,
    txId: row.txId,
    token: "USDC",
    amount: row.amount?.toString() ?? null,
    failure: row.failure,
    to: null,
    round: row.round,
    createdAt: at,
    updatedAt: at,
  };
}

/** An account's EVM alias is fixed once the mirror has it; one it hasn't seen yet is asked again after a while. */
const ALIAS_MISS_TTL_MS = 5 * 60_000;
const aliases = new Map<string, { evm: string | null; at: number }>();

/** The addresses RoundBook may know an account by: its long-zero form, and its EVM alias once the mirror has one. */
async function ownersOfAccount(net: Network, account: EntityId): Promise<string[]> {
  const key = `${net}:${account}`;
  let known = aliases.get(key);
  if (!known || (known.evm === null && Date.now() - known.at > ALIAS_MISS_TTL_MS)) {
    try {
      const info = await accountInfo(net, account);
      known = { evm: info?.evmAddress ?? null, at: Date.now() };
      aliases.set(key, known);
    } catch {
      // Not remembered: the next read asks again. The long-zero form still finds its calls.
    }
  }
  return [...new Set([entityIdToEvmAddress(account).toLowerCase(), ...(known?.evm ? [known.evm] : [])])];
}

/**
 * An account's Activity a page at a time, newest first: what this browser did here (and the worker did for it), and
 * everything that reached the account on chain without it, with its HashScan link: calls made elsewhere, the House's
 * payouts and refunds, live requests and sell-backs. A transaction in both is shown once, as this browser wrote it,
 * corrected when the House never filled it (the transaction went through; the call or sale didn't happen).
 */
export async function accountActivity(
  net: Network,
  account: EntityId,
  browser: string | null,
  page: {
    limit: number;
    before?: Date;
    actions: readonly string[];
    agent?: { id: string; evm: string | null };
  },
): Promise<{ views: ActivityView[]; next: string | null }> {
  const owners = await ownersOfAccount(net, account);
  const [rows, chain] = await Promise.all([
    recentActivity(db(), net, account, browser, {
      limit: page.limit + 1,
      before: page.before,
      actions: page.actions,
      agentId: page.agent?.id,
    }),
    // An agent with no address yet has made no call on chain.
    page.agent && !page.agent.evm
      ? Promise.resolve([])
      : chainActivity(db(), net, owners, {
          limit: page.limit + 1,
          beforeMs: page.before?.getTime(),
          actions: page.actions,
          agent: page.agent?.evm ?? undefined,
        }),
  ]);
  const settledOnARound = rows.filter(
    (r) => r.state === "done" && r.txId && (r.action === "call" || r.action === "sell-back"),
  );
  const [known, unfilled] = await Promise.all([
    knownActivityTxIds(
      db(),
      net,
      account,
      browser,
      chain.map((c) => c.txId),
    ),
    unfilledRequests(
      db(),
      net,
      settledOnARound.map((r) => r.txId as string),
    ),
  ]);
  const fresh = chain.filter((c) => !known.has(c.txId.toLowerCase()));
  const named = await agentsNamed(
    net,
    rows.flatMap((r) => (r.agentId ? [r.agentId] : [])),
    fresh.flatMap((c) => (c.agent ? [c.agent] : [])),
  );
  const views = [
    ...rows.map((row) => {
      const view = {
        ...activityView(row),
        agent: row.agentId ? (named.byId.get(row.agentId) ?? null) : null,
      };
      const ended = row.txId ? unfilled.get(row.txId.toLowerCase()) : undefined;
      return ended && view.state === "done" ? { ...view, state: "cancelled" as const, failure: ended } : view;
    }),
    ...fresh.map((c) => ({ ...chainView(c), agent: c.agent ? (named.byEvm.get(c.agent) ?? null) : null })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shown = views.slice(0, page.limit);
  return { views: shown, next: views.length > page.limit ? (shown.at(-1)?.createdAt ?? null) : null };
}

type AgentName = { id: string; name: string };

/** The agents a page of Activity names, by id (rows the app wrote) and by address (rows read from the chain). */
async function agentsNamed(
  net: Network,
  ids: readonly string[],
  evms: readonly string[],
): Promise<{ byId: Map<string, AgentName>; byEvm: Map<string, AgentName> }> {
  const byId = new Map<string, AgentName>();
  const byEvm = new Map<string, AgentName>();
  if (ids.length === 0 && evms.length === 0) return { byId, byEvm };
  const found = await db()
    .select({ id: schema.agents.id, name: schema.agents.name, evm: schema.agents.evmAddress })
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.net, net),
        or(
          ids.length ? inArray(schema.agents.id, [...new Set(ids)]) : undefined,
          evms.length ? inArray(schema.agents.evmAddress, [...new Set(evms)]) : undefined,
        ),
      ),
    );
  for (const a of found) {
    byId.set(a.id, { id: a.id, name: a.name });
    if (a.evm) byEvm.set(a.evm.toLowerCase(), { id: a.id, name: a.name });
  }
  return { byId, byEvm };
}

/** An agent named by the Activity filter, with the address its calls carry on chain; null when unknown here. */
export async function agentForFilter(
  net: Network,
  id: string,
): Promise<{ id: string; evm: string | null } | null> {
  const [row] = await db()
    .select({ id: schema.agents.id, evm: schema.agents.evmAddress })
    .from(schema.agents)
    .where(and(eq(schema.agents.net, net), eq(schema.agents.id, id)));
  return row ? { id: row.id, evm: row.evm?.toLowerCase() ?? null } : null;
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
