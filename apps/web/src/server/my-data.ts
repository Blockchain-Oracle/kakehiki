import { type EntityId, entityIdToEvmAddress, type Network } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { and, desc, eq, gt, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { db } from "./db";
import type { Owner } from "./session";

/**
 * What Kakehiki keeps about an account, off-chain: the visit it last made (for "While you were away"), the export of
 * everything it keeps, and Forget me, which deletes it (flows/money.md §7). Records on Hedera stay: nobody can
 * delete them.
 */

const USDC = 1e6;
/** "While you were away" shows on the first visit after this long. */
export const AWAY_AFTER_MS = 8 * 3600_000;

/** The EVM addresses that name an account as a position's owner: its long-zero form and its alias. */
async function evmsOf(net: Network, owner: Owner): Promise<string[]> {
  const list = new Set<string>([entityIdToEvmAddress(owner.accountId as EntityId).toLowerCase()]);
  if (owner.evmAddress) list.add(owner.evmAddress.toLowerCase());
  const [row] = await db()
    .select({ evm: schema.accounts.evmAddress })
    .from(schema.accounts)
    .where(and(eq(schema.accounts.net, net), eq(schema.accounts.accountId, owner.accountId)));
  if (row?.evm) list.add(row.evm.toLowerCase());
  return [...list];
}

export interface AwaySummary {
  sinceMs: number;
  results: { won: number; lost: number; voided: number };
  decisions: number;
  collect: { usd: number; positions: number };
}

/**
 * Records this visit and returns the one before it, atomically (a second tab waits on the row and sees this visit).
 * When the last visit was 8 h ago or more, the summary of what happened since comes with it, once.
 */
export async function recordVisit(
  net: Network,
  owner: Owner,
  kind: "test" | "native" | "evm",
): Promise<AwaySummary | null> {
  const result = await db().execute<{ prev: Date | string | null }>(sql`
    with prev as (
      select last_seen_at from accounts where net = ${net} and account_id = ${owner.accountId} for update
    ), up as (
      insert into accounts (net, account_id, evm_address, kind, last_seen_at)
      values (${net}, ${owner.accountId}, ${owner.evmAddress}, ${kind}, now())
      on conflict (net, account_id) do update set last_seen_at = now()
      returning 1
    )
    select (select last_seen_at from prev) as prev, (select count(*) from up) as n`);
  const raw = result.rows[0]?.prev ?? null;
  if (!raw) return null;
  const prevMs = new Date(raw).getTime();
  if (Date.now() - prevMs < AWAY_AFTER_MS) return null;
  return awaySince(net, owner, prevMs);
}

async function awaySince(net: Network, owner: Owner, sinceMs: number): Promise<AwaySummary> {
  const evms = await evmsOf(net, owner);
  const lowerOwner = sql`lower(${schema.positions.owner})`;
  const [results] = await db()
    .select({
      won: sql<number>`count(*) filter (where ${schema.positions.status} in ('paid', 'claimable') and ${schema.rounds.status} = 'settled')`,
      lost: sql<number>`count(*) filter (where ${schema.positions.status} = 'lost')`,
      voided: sql<number>`count(*) filter (where ${schema.rounds.status} = 'voided')`,
    })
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
      and(eq(schema.positions.net, net), inArray(lowerOwner, evms), gt(schema.rounds.finishedAtMs, sinceMs)),
    );
  const [decided] = await db()
    .select({ n: sql<number>`count(*)` })
    .from(schema.decisions)
    .innerJoin(schema.agents, eq(schema.agents.id, schema.decisions.agentId))
    .where(
      and(
        eq(schema.agents.net, net),
        eq(schema.agents.ownerAccount, owner.accountId),
        gt(schema.decisions.createdAt, new Date(sinceMs)),
      ),
    );
  const [collect] = await db()
    .select({
      units: sql<string>`coalesce(sum(${schema.positions.payout}), 0)`,
      n: sql<number>`count(*)`,
    })
    .from(schema.positions)
    .where(
      and(eq(schema.positions.net, net), inArray(lowerOwner, evms), eq(schema.positions.status, "claimable")),
    );
  return {
    sinceMs,
    results: {
      won: Number(results?.won ?? 0),
      lost: Number(results?.lost ?? 0),
      voided: Number(results?.voided ?? 0),
    },
    decisions: Number(decided?.n ?? 0),
    collect: { usd: Number(collect?.units ?? 0) / USDC, positions: Number(collect?.n ?? 0) },
  };
}

/** Agents that still run (or could): Forget me waits until they are deleted. */
const LIVE_STATES = ["publishing", "active", "paused", "stopped"] as const;

export async function liveAgents(net: Network, account: string): Promise<string[]> {
  const rows = await db()
    .select({ name: schema.agents.name })
    .from(schema.agents)
    .where(
      and(
        eq(schema.agents.net, net),
        eq(schema.agents.ownerAccount, account),
        inArray(schema.agents.state, [...LIVE_STATES]),
        isNull(schema.agents.deletedAt),
      ),
    );
  return rows.map((r) => r.name);
}

/**
 * Everything Kakehiki keeps about an account, as JSON: an allowlist of fields, never agents' sealed keys, push
 * encryption keys, API key hashes or anyone else's rows.
 */
export async function exportData(net: Network, owner: Owner) {
  const account = owner.accountId;
  const d = db();
  const agents = await d
    .select()
    .from(schema.agents)
    .where(and(eq(schema.agents.net, net), eq(schema.agents.ownerAccount, account)));
  const ids = agents.map((a) => a.id);
  const some = <T>(q: () => Promise<T[]>) => (ids.length > 0 ? q() : Promise.resolve([] as T[]));
  const [accountRow, activity, decisions, memory, asks, voiceCalls, voiceTurns, devices, keys] =
    await Promise.all([
      d
        .select()
        .from(schema.accounts)
        .where(and(eq(schema.accounts.net, net), eq(schema.accounts.accountId, account))),
      d
        .select()
        .from(schema.activity)
        .where(and(eq(schema.activity.net, net), eq(schema.activity.account, account)))
        .orderBy(desc(schema.activity.createdAt)),
      some(() =>
        d
          .select()
          .from(schema.decisions)
          .where(inArray(schema.decisions.agentId, ids))
          .orderBy(schema.decisions.agentId, schema.decisions.n),
      ),
      some(() => d.select().from(schema.agentMemory).where(inArray(schema.agentMemory.agentId, ids))),
      some(() => d.select().from(schema.agentAsks).where(inArray(schema.agentAsks.agentId, ids))),
      d
        .select()
        .from(schema.voiceCalls)
        .where(and(eq(schema.voiceCalls.net, net), eq(schema.voiceCalls.account, account))),
      d
        .select()
        .from(schema.voiceTurns)
        .where(and(eq(schema.voiceTurns.net, net), eq(schema.voiceTurns.account, account)))
        .orderBy(schema.voiceTurns.createdAt),
      d
        .select()
        .from(schema.pushSubscriptions)
        .where(and(eq(schema.pushSubscriptions.net, net), eq(schema.pushSubscriptions.account, account))),
      d
        .select()
        .from(schema.apiKeys)
        .where(and(eq(schema.apiKeys.net, net), eq(schema.apiKeys.account, account))),
    ]);
  return {
    exportedAt: new Date().toISOString(),
    network: net,
    account: {
      id: account,
      evmAddress: owner.evmAddress,
      kind: accountRow[0]?.kind ?? null,
      firstSeenAt: accountRow[0]?.createdAt ?? null,
      lastSeenAt: accountRow[0]?.lastSeenAt ?? null,
    },
    onHedera:
      "Transactions, decision records and agent profiles are on Hedera's public ledger; the decisions below are copies of those records.",
    agents: agents.map((a) => ({
      id: a.id,
      name: a.name,
      kind: a.kind,
      state: a.state,
      autonomy: a.autonomy,
      account: a.accountId,
      evmAddress: a.evmAddress,
      decisionTopic: a.decisionTopicId,
      profileTopic: a.profileTopicId,
      uaid: a.uaid,
      erc8004Id: a.erc8004Id,
      limits: a.limits,
      settings: a.settings,
      createdAt: a.createdAt,
      deletedAt: a.deletedAt,
    })),
    decisions: decisions.map((x) => ({
      agentId: x.agentId,
      n: x.n,
      outcome: x.outcome,
      action: x.action,
      reason: x.reason,
      inputs: x.inputs,
      checks: x.checks,
      model: x.model,
      chance: x.chance,
      executionState: x.executionState,
      executionTxId: x.executionTxId,
      recordHash: x.recordHash,
      thinkingUsd: x.thinkingUsd,
      createdAt: x.createdAt,
    })),
    memory: memory.map((m) => ({
      agentId: m.agentId,
      kind: m.kind,
      text: m.text,
      source: m.source,
      disputed: m.disputed,
      forgottenAt: m.forgottenAt,
      createdAt: m.createdAt,
    })),
    asks: asks.map((a) => ({
      agentId: a.agentId,
      summary: a.summary,
      action: a.action,
      state: a.state,
      decidedOn: a.decidedOn,
      createdAt: a.createdAt,
      decidedAt: a.decidedAt,
    })),
    activity: activity.map((a) => ({
      action: a.action,
      state: a.state,
      actor: a.actor,
      agentId: a.agentId,
      surface: a.surface,
      txId: a.txId,
      token: a.token,
      amount: a.amount?.toString() ?? null,
      object: a.objectRef,
      failure: a.failure,
      createdAt: a.createdAt,
    })),
    voice: {
      calls: voiceCalls.map((c) => ({
        startedAt: c.startedAt,
        endedAt: c.endedAt,
        seconds: c.seconds,
        endReason: c.endReason,
      })),
      turns: voiceTurns.map((t) => ({
        role: t.role,
        surface: t.surface,
        text: t.text,
        createdAt: t.createdAt,
      })),
    },
    pushDevices: devices.map((p) => ({
      service: new URL(p.endpoint).host,
      kinds: p.kinds,
      hideAmounts: p.hideAmounts,
      timeZone: p.tz,
      quietHours: p.quiet,
      createdAt: p.createdAt,
    })),
    apiKeys: keys.map((k) => ({
      name: k.name,
      prefix: k.prefix,
      drafts: k.drafts,
      createdAt: k.createdAt,
      lastUsedAt: k.lastUsedAt,
      revokedAt: k.revokedAt,
    })),
  };
}

export interface ForgetReceipt {
  deleted: Record<string, number>;
  stays: string[];
}

/**
 * Deletes what Kakehiki keeps about an account off-chain, in one transaction: its agents' memories, asks, test
 * reads and model calls; draft agents; push devices and their sent log; voice calls and turns; API keys; Activity
 * copies; the account row. Deleted agents keep their public rows (their decisions are on Hedera and read-only).
 */
export async function forget(net: Network, account: string): Promise<ForgetReceipt> {
  return db().transaction(async (tx) => {
    const agents = await tx
      .select({ id: schema.agents.id, state: schema.agents.state })
      .from(schema.agents)
      .where(and(eq(schema.agents.net, net), eq(schema.agents.ownerAccount, account)));
    const ids = agents.map((a) => a.id);
    const drafts = agents.filter((a) => a.state === "draft").map((a) => a.id);
    const count = async (q: Promise<unknown[]>) => (await q).length;
    const deleted: Record<string, number> = {};
    if (ids.length > 0) {
      deleted.memories = await count(
        tx
          .delete(schema.agentMemory)
          .where(inArray(schema.agentMemory.agentId, ids))
          .returning({ id: schema.agentMemory.id }),
      );
      deleted.asks = await count(
        tx
          .delete(schema.agentAsks)
          .where(inArray(schema.agentAsks.agentId, ids))
          .returning({ id: schema.agentAsks.id }),
      );
      deleted.modelCalls = await count(
        tx
          .delete(schema.modelCalls)
          .where(inArray(schema.modelCalls.agentId, ids))
          .returning({ id: schema.modelCalls.id }),
      );
      // Agent rows: drafts go entirely; a deleted agent keeps its public identity, its owner's words go.
      if (drafts.length > 0)
        deleted.drafts = await count(
          tx
            .delete(schema.agents)
            .where(
              and(
                inArray(schema.agents.id, drafts),
                notInArray(
                  schema.agents.id,
                  tx.select({ id: schema.decisions.agentId }).from(schema.decisions),
                ),
              ),
            )
            .returning({ id: schema.agents.id }),
        );
      await tx
        .update(schema.agents)
        .set({ settings: {}, keyCiphertext: null, keyNonce: null })
        .where(and(inArray(schema.agents.id, ids), eq(schema.agents.state, "deleted")));
    }
    deleted.testReads = await count(
      tx
        .delete(schema.agentTestReads)
        .where(and(eq(schema.agentTestReads.net, net), eq(schema.agentTestReads.owner, account)))
        .returning({ id: schema.agentTestReads.id }),
    );
    deleted.pushDevices = await count(
      tx
        .delete(schema.pushSubscriptions)
        .where(and(eq(schema.pushSubscriptions.net, net), eq(schema.pushSubscriptions.account, account)))
        .returning({ id: schema.pushSubscriptions.id }),
    );
    await tx
      .delete(schema.pushSent)
      .where(and(eq(schema.pushSent.net, net), eq(schema.pushSent.account, account)));
    deleted.voiceTurns = await count(
      tx
        .delete(schema.voiceTurns)
        .where(and(eq(schema.voiceTurns.net, net), eq(schema.voiceTurns.account, account)))
        .returning({ id: schema.voiceTurns.id }),
    );
    deleted.voiceCalls = await count(
      tx
        .delete(schema.voiceCalls)
        .where(and(eq(schema.voiceCalls.net, net), eq(schema.voiceCalls.account, account)))
        .returning({ id: schema.voiceCalls.id }),
    );
    deleted.apiKeys = await count(
      tx
        .delete(schema.apiKeys)
        .where(and(eq(schema.apiKeys.net, net), eq(schema.apiKeys.account, account)))
        .returning({ id: schema.apiKeys.id }),
    );
    deleted.activity = await count(
      tx
        .delete(schema.activity)
        .where(and(eq(schema.activity.net, net), eq(schema.activity.account, account)))
        .returning({ id: schema.activity.id }),
    );
    await tx
      .delete(schema.accounts)
      .where(and(eq(schema.accounts.net, net), eq(schema.accounts.accountId, account)));
    return {
      deleted,
      stays: ["transactions", "decision records", "agent profiles"],
    };
  });
}
