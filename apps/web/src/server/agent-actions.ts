import {
  AGENT_RULES,
  type AgentDraft,
  AUTONOMY,
  type Autonomy,
  agentDraftSchema,
  agentPolicyAbi,
  BUILT_KINDS,
  currentDeployment,
  type EntityId,
  NETWORK_CONFIG,
  type Network,
} from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { publicClient, tokenAllowance } from "@kakehiki/hedera";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Hex } from "viem";
import { z } from "zod";
import { countMine, MAX_PER_OWNER, nameTaken } from "./agents";
import { db } from "./db";
import { type Owner, owns } from "./session";

/**
 * Everything an owner can do to an agent from the web. Each call proves ownership first (the signed-in cookie for the
 * agent's owner account on its network); nothing here holds or uses a key. Money moves are the owner's own wallet
 * signatures (the USDC allowance, `AgentPolicy.set` and `revoke`); the worker does what needs the agent's key.
 */

type AgentRow = typeof schema.agents.$inferSelect;
export type Refusal = { error: string; status: number; params?: Record<string, string | number> };
const refuse = (error: string, status = 400, params?: Refusal["params"]): Refusal => ({
  error,
  status,
  params,
});

/** The owner of `row`, when this browser has proven it; a refusal otherwise. */
export async function ownerOf(row: AgentRow): Promise<Owner | Refusal> {
  const owner = await owns(row.net, row.ownerAccount);
  return owner ?? refuse("sign-in-needed", 401);
}

export const isRefusal = (value: unknown): value is Refusal =>
  typeof value === "object" && value !== null && "error" in value && "status" in value;

const createSchema = z.object({
  net: z.enum(["testnet", "mainnet"]),
  owner: z.string().regex(/^0\.0\.\d+$/),
  draft: agentDraftSchema,
});

/** Writes a new agent as `publishing`; the worker's provisioner takes it from there, one step at a time. */
export async function createAgent(input: unknown): Promise<{ id: string } | Refusal> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return refuse("bad-request", 400, { why: parsed.error.issues[0]?.message ?? "" });
  const { net, draft } = parsed.data;
  const owner = await owns(net, parsed.data.owner);
  if (!owner) return refuse("sign-in-needed", 401);
  if (!owner.evmAddress) return refuse("no-evm-address");
  if (!BUILT_KINDS.includes(draft.kind)) return refuse("kind-not-built");
  if (draft.autonomy === "auto")
    return refuse("agent-auto-needs-decisions", 400, { n: AGENT_RULES.autoNeedsDecisions });
  if (!currentDeployment(net)) return refuse("no-deployment", 409);
  if ((await countMine(net, owner.accountId)) >= MAX_PER_OWNER)
    return refuse("agent-max-count", 409, { n: MAX_PER_OWNER, network: net });
  if (await nameTaken(net, draft.name)) return refuse("agent-name-taken", 409, { network: net });
  let copiedFrom: string | null = null;
  if (draft.copiedFrom) {
    const [source] = await db()
      .select({ id: schema.agents.id })
      .from(schema.agents)
      .where(eq(schema.agents.id, draft.copiedFrom));
    copiedFrom = source?.id ?? null;
  }
  const [row] = await db()
    .insert(schema.agents)
    .values({
      net,
      ownerAccount: owner.accountId,
      ownerEvm: owner.evmAddress.toLowerCase(),
      kind: draft.kind,
      name: draft.name.trim(),
      autonomy: draft.autonomy,
      state: "publishing",
      copiedFrom,
      limits: {
        ...draft.limits,
        assets: draft.inputs.assets,
        cadences: draft.inputs.cadences,
      },
      settings: {
        bio: draft.bio,
        picture: draft.picture,
        inputs: { ...draft.inputs, persona: draft.persona, instructions: draft.instructions },
      },
    })
    .returning({ id: schema.agents.id });
  if (!row) return refuse("unavailable", 503);
  return { id: row.id };
}

/** The draft fields an existing agent was made with: what Copy fills in (not memory, picture or name, A6). */
export function draftOf(row: AgentRow): Partial<AgentDraft> {
  const s = row.settings as { inputs?: Record<string, unknown> };
  const inputs = s.inputs ?? {};
  const limits = row.limits as Partial<AgentDraft["limits"]>;
  return {
    kind: row.kind as AgentDraft["kind"],
    persona: inputs.persona as AgentDraft["persona"],
    instructions: String(inputs.instructions ?? ""),
    inputs: {
      assets: inputs.assets as AgentDraft["inputs"]["assets"],
      cadences: inputs.cadences as AgentDraft["inputs"]["cadences"],
      sources: inputs.sources as AgentDraft["inputs"]["sources"],
      moveBps: Number(inputs.moveBps ?? 30),
    },
    autonomy: row.autonomy === "auto" ? "ask" : (row.autonomy as Autonomy),
    limits: {
      perTradeUsd: Number(limits.perTradeUsd ?? 1),
      perDayUsd: Number(limits.perDayUsd ?? 5),
      budgetUsd: Number(limits.budgetUsd ?? 10),
      expiresDay: Number(limits.expiresDay ?? 0),
      askAboveUsd: limits.askAboveUsd ?? null,
      stopAfterLosses: limits.stopAfterLosses ?? null,
    },
    copiedFrom: row.id,
  };
}

async function decisionCount(agentId: string): Promise<number> {
  const [row] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.decisions)
    .where(eq(schema.decisions.agentId, agentId));
  return row?.n ?? 0;
}

const settingsOf = (row: AgentRow) => row.settings as Record<string, unknown>;

const controlSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("check") }),
  z.object({ action: z.literal("autonomy"), autonomy: z.enum(AUTONOMY) }),
  z.object({ action: z.literal("sync-limits") }),
  z.object({
    action: z.literal("agent-limits"),
    askAboveUsd: z.number().positive().max(100).nullable(),
    stopAfterLosses: z.number().int().min(1).max(50).nullable(),
  }),
  z.object({
    action: z.literal("profile"),
    bio: z.string().trim().max(AGENT_RULES.bioMax).optional(),
    instructions: z.string().trim().max(600).optional(),
  }),
]);

/** Pause, resume, check now, autonomy, profile edits, and reading new limits back from the chain. */
export async function controlAgent(row: AgentRow, input: unknown): Promise<{ ok: true } | Refusal> {
  const parsed = controlSchema.safeParse(input);
  if (!parsed.success) return refuse("bad-request");
  const owner = await ownerOf(row);
  if (isRefusal(owner)) return owner;
  if (row.deletedAt || settingsOf(row).deleteAt) return refuse("agent-deleted", 409);
  const body = parsed.data;
  const where = eq(schema.agents.id, row.id);
  const settings = settingsOf(row);
  switch (body.action) {
    case "pause":
      if (row.state !== "active") return refuse("agent-not-active", 409);
      await db().update(schema.agents).set({ state: "paused" }).where(where);
      return { ok: true };
    case "resume":
      if (row.state !== "paused" && row.state !== "stopped") return refuse("agent-not-paused", 409);
      // A stopped agent comes back only when its policy is live again (PolicyWatch stops it otherwise).
      if (row.state === "stopped" && !(await policyLive(row))) return refuse("agent-policy-off", 409);
      await db()
        .update(schema.agents)
        .set({ state: "active", settings: { ...settings, stoppedWhy: null, streakResetAt: Date.now() } })
        .where(where);
      return { ok: true };
    case "check":
      if (row.state !== "active") return refuse("agent-paused", 409);
      await db()
        .update(schema.agents)
        .set({ settings: { ...settings, checkNowAt: Date.now() } })
        .where(where);
      return { ok: true };
    case "autonomy": {
      if (body.autonomy === "auto") {
        const n = await decisionCount(row.id);
        if (n < AGENT_RULES.autoNeedsDecisions)
          return refuse("agent-auto-needs-decisions", 409, { n: AGENT_RULES.autoNeedsDecisions, have: n });
      }
      await db().update(schema.agents).set({ autonomy: body.autonomy }).where(where);
      return { ok: true };
    }
    case "agent-limits":
      await db()
        .update(schema.agents)
        .set({
          limits: {
            ...(row.limits as object),
            askAboveUsd: body.askAboveUsd,
            stopAfterLosses: body.stopAfterLosses,
          },
        })
        .where(where);
      return { ok: true };
    case "sync-limits": {
      const budget = await readBudget(row);
      if (!budget) return refuse("unavailable", 503);
      await db()
        .update(schema.agents)
        .set({
          limits: {
            ...(row.limits as object),
            perTradeUsd: budget.perTradeUsd,
            perDayUsd: budget.perDayUsd,
            budgetUsd: budget.allowanceUsd,
            assets: budget.assets,
            cadences: budget.cadences,
            expiresDay: budget.expiresDay,
          },
        })
        .where(where);
      return { ok: true };
    }
    case "profile": {
      const inputs = { ...((settings.inputs as object) ?? {}) } as Record<string, unknown>;
      if (body.instructions !== undefined) inputs.instructions = body.instructions;
      await db()
        .update(schema.agents)
        .set({ settings: { ...settings, inputs, ...(body.bio !== undefined ? { bio: body.bio } : {}) } })
        .where(where);
      return { ok: true };
    }
  }
}

const ASSET_BITS = ["BTC", "ETH", "HBAR"] as const;
const CADENCE_BITS = ["5m", "15m"] as const;
const USDC = 1e6;

export interface Budget {
  /** The owner's USDC allowance to the House vault: what all their agents (and nothing else) can draw on. */
  allowanceUsd: number;
  perTradeUsd: number;
  perDayUsd: number;
  spentTodayUsd: number;
  assets: (typeof ASSET_BITS)[number][];
  cadences: (typeof CADENCE_BITS)[number][];
  expiresDay: number;
  /** True when `AgentPolicy` lets it act now. */
  live: boolean;
  /** The vault and policy contracts the owner signs against. */
  vault: { id: EntityId; address: Hex };
  policy: { id: EntityId; address: Hex };
  usdc: EntityId;
}

/** The agent's budget as the chain has it: the owner's allowance and the agent's `AgentPolicy` row. */
export async function readBudget(row: AgentRow): Promise<Budget | null> {
  const deployment = currentDeployment(row.net);
  if (!deployment) return null;
  const usdc = NETWORK_CONFIG[row.net].usdc;
  const vault = deployment.contracts.HouseVault;
  const policyContract = deployment.contracts.AgentPolicy;
  const [allowance, policy, live] = await Promise.all([
    tokenAllowance(row.net, row.ownerAccount as EntityId, vault.id as EntityId, usdc).catch(() => 0),
    row.ownerEvm && row.evmAddress
      ? (publicClient(row.net)
          .readContract({
            address: policyContract.address as Hex,
            abi: agentPolicyAbi,
            functionName: "policies",
            args: [row.ownerEvm as Hex, row.evmAddress as Hex],
          })
          .catch(() => null) as Promise<
          readonly [bigint, bigint, bigint, number, number, number, number] | null
        >)
      : Promise.resolve(null),
    policyLive(row),
  ]);
  const [perTrade, perDay, spent, day, assets, cadences, expiresDay] = policy ?? [0n, 0n, 0n, 0, 0, 0, 0];
  const today = Math.floor(Date.now() / 86_400_000);
  return {
    allowanceUsd: allowance / USDC,
    perTradeUsd: Number(perTrade) / USDC,
    perDayUsd: Number(perDay) / USDC,
    spentTodayUsd: day === today ? Number(spent) / USDC : 0,
    assets: ASSET_BITS.filter((_, i) => (assets & (1 << i)) !== 0),
    cadences: CADENCE_BITS.filter((_, i) => (cadences & (1 << i)) !== 0),
    expiresDay,
    live,
    vault: { id: vault.id as EntityId, address: vault.address as Hex },
    policy: { id: policyContract.id as EntityId, address: policyContract.address as Hex },
    usdc,
  };
}

async function policyLive(row: AgentRow): Promise<boolean> {
  const deployment = currentDeployment(row.net);
  if (!deployment || !row.ownerEvm || !row.evmAddress) return false;
  return publicClient(row.net)
    .readContract({
      address: deployment.contracts.AgentPolicy.address as Hex,
      abi: agentPolicyAbi,
      functionName: "isActive",
      args: [row.ownerEvm as Hex, row.evmAddress as Hex],
    })
    .catch(() => false) as Promise<boolean>;
}

/**
 * Delete (flows/agents.md §8): stops it now and hands it to the worker, which returns its HBAR to the owner and
 * deletes its Hedera account with its own key. The owner's wallet has already revoked the policy and the allowance
 * (the modal's first steps); open positions run to their result and pay the owner. Its decisions stay on Hedera.
 */
export async function deleteAgent(row: AgentRow, confirmName: string): Promise<{ ok: true } | Refusal> {
  const owner = await ownerOf(row);
  if (isRefusal(owner)) return owner;
  if (row.isHouse) return refuse("agent-house", 403);
  if (row.deletedAt) return { ok: true };
  if (confirmName.trim() !== row.name) return refuse("agent-delete-name");
  await db()
    .update(schema.agents)
    .set({
      state: "stopped",
      settings: { ...settingsOf(row), stoppedWhy: "deleting", deleteAt: Date.now() },
    })
    .where(eq(schema.agents.id, row.id));
  return { ok: true };
}

const memorySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("teach"), text: z.string().trim().min(3).max(280) }),
  z.object({ action: z.literal("edit"), id: z.string().uuid(), text: z.string().trim().min(3).max(280) }),
  z.object({ action: z.literal("forget"), id: z.string().uuid() }),
  z.object({ action: z.literal("disagree"), id: z.string().uuid(), text: z.string().trim().min(3).max(280) }),
  z.object({ action: z.literal("forget-all") }),
]);

/** What the owner teaches, edits, disputes or forgets; the next decision's memory hash shows the change. */
export async function editMemory(row: AgentRow, input: unknown): Promise<{ ok: true } | Refusal> {
  const parsed = memorySchema.safeParse(input);
  if (!parsed.success) return refuse("bad-request");
  const owner = await ownerOf(row);
  if (isRefusal(owner)) return owner;
  const body = parsed.data;
  const mine = (id: string) => and(eq(schema.agentMemory.id, id), eq(schema.agentMemory.agentId, row.id));
  const now = new Date();
  switch (body.action) {
    case "teach":
      await db()
        .insert(schema.agentMemory)
        .values({ agentId: row.id, kind: "knows", text: body.text, source: "owner" });
      break;
    case "edit":
      await db()
        .update(schema.agentMemory)
        .set({ text: body.text })
        .where(and(mine(body.id), eq(schema.agentMemory.kind, "knows")));
      break;
    case "forget":
      await db().update(schema.agentMemory).set({ forgottenAt: now }).where(mine(body.id));
      break;
    case "disagree":
      await db()
        .update(schema.agentMemory)
        .set({ disputed: true })
        .where(and(mine(body.id), eq(schema.agentMemory.kind, "learned")));
      await db()
        .insert(schema.agentMemory)
        .values({ agentId: row.id, kind: "knows", text: body.text, source: "owner" });
      break;
    case "forget-all":
      await db()
        .update(schema.agentMemory)
        .set({ forgottenAt: now })
        .where(and(eq(schema.agentMemory.agentId, row.id), isNull(schema.agentMemory.forgottenAt)));
      // The runner writes "Memory cleared by owner" to its topic on its next check.
      await db()
        .update(schema.agents)
        .set({ settings: { ...settingsOf(row), memoryClearedAt: now.getTime() } })
        .where(eq(schema.agents.id, row.id));
      break;
  }
  return { ok: true };
}

/** Approve or decline a waiting ask; the worker sends an approved one (or finds it expired). */
export async function answerAsk(
  row: AgentRow,
  askId: string,
  answer: "approve" | "decline",
  on: string,
): Promise<{ state: string } | Refusal> {
  const owner = await ownerOf(row);
  if (isRefusal(owner)) return owner;
  const [ask] = await db()
    .select()
    .from(schema.agentAsks)
    .where(and(eq(schema.agentAsks.id, askId), eq(schema.agentAsks.agentId, row.id)));
  if (!ask) return refuse("not-found", 404);
  if (ask.state !== "waiting") return { state: ask.state };
  if (ask.expiresAt.getTime() <= Date.now()) {
    await db().update(schema.agentAsks).set({ state: "expired" }).where(eq(schema.agentAsks.id, ask.id));
    return { state: "expired" };
  }
  const state = answer === "approve" ? "approved" : "declined";
  const updated = await db()
    .update(schema.agentAsks)
    .set({ state, decidedAt: new Date(), decidedOn: on })
    .where(and(eq(schema.agentAsks.id, ask.id), eq(schema.agentAsks.state, "waiting")))
    .returning({ state: schema.agentAsks.state });
  return { state: updated[0]?.state ?? "answered" };
}

/** Test reads one owner may ask for in a day (each is a real model call). */
const TEST_READS_PER_OWNER_PER_DAY = 25;

const testReadSchema = z.object({
  net: z.enum(["testnet", "mainnet"]),
  owner: z.string().regex(/^0\.0\.\d+$/),
  draft: agentDraftSchema,
});

/** Queues one test read of a draft; the worker runs it on live data with nothing sent. */
export async function queueTestRead(input: unknown): Promise<{ id: string } | Refusal> {
  const parsed = testReadSchema.safeParse(input);
  if (!parsed.success) return refuse("bad-request", 400, { why: parsed.error.issues[0]?.message ?? "" });
  const { net, draft } = parsed.data;
  const owner = await owns(net, parsed.data.owner);
  if (!owner) return refuse("sign-in-needed", 401);
  const [today] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.agentTestReads)
    .where(
      and(
        eq(schema.agentTestReads.net, net),
        eq(schema.agentTestReads.owner, owner.accountId),
        sql`${schema.agentTestReads.createdAt} > now() - interval '1 day'`,
      ),
    );
  if ((today?.n ?? 0) >= TEST_READS_PER_OWNER_PER_DAY) return refuse("agent-brain-budget", 429);
  const [row] = await db()
    .insert(schema.agentTestReads)
    .values({ net, owner: owner.accountId, draft: draft as Record<string, unknown>, state: "waiting" })
    .returning({ id: schema.agentTestReads.id });
  return row ? { id: row.id } : refuse("unavailable", 503);
}

export async function readTestRead(id: string, net: Network) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [row] = await db()
    .select()
    .from(schema.agentTestReads)
    .where(and(eq(schema.agentTestReads.id, id), eq(schema.agentTestReads.net, net)));
  if (!row) return null;
  if (!(await owns(row.net, row.owner))) return null;
  return {
    id: row.id,
    state: row.state,
    result: row.result,
    error: row.error,
    costUsd: row.costUsd === null ? null : Number(row.costUsd),
    atMs: row.createdAt.getTime(),
  };
}
