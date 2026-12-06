import {
  AGENT_RULES,
  type AgentDraft,
  AUTONOMY,
  type Autonomy,
  agentDraftSchema,
  agentPolicyAbi,
  BORROW,
  BUILT_KINDS,
  currentDeployment,
  DCA_RULES,
  type EntityId,
  JOBS,
  NETWORK_CONFIG,
  type Network,
} from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import {
  type DcaPlanSnapshot,
  findDcaPlan,
  type GuardSnapshot,
  grantLive,
  guardLive,
  planSnapshot,
  publicClient,
  readDcaPlan,
  readGrant,
  readGuard,
  tokenAllowance,
  tokenRelationship,
} from "@kakehiki/hedera";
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

/**
 * The owner of `row`, when this browser has proven it; a refusal otherwise. `known` is the owners a voice call proved
 * when it started (its sideband answers outside any request, so there is no cookie to read).
 */
export async function ownerOf(row: AgentRow, known?: readonly Owner[]): Promise<Owner | Refusal> {
  const owner = known
    ? (known.find((o) => o.net === row.net && o.accountId === row.ownerAccount) ?? null)
    : await owns(row.net, row.ownerAccount);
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
  // A Treasury agent proposes for one treasury its owner holds a seat in, and a treasury has one agent at a time.
  let treasuryId: string | null = null;
  if (draft.kind === "treasury" && draft.treasury) {
    const [treasury] = await db()
      .select()
      .from(schema.treasuries)
      .where(and(eq(schema.treasuries.net, net), eq(schema.treasuries.accountId, draft.treasury.account)));
    if (!treasury) return refuse("treasury-not-found", 404);
    if (!treasury.owners.some((o) => o.accountId === owner.accountId))
      return refuse("treasury-not-owner", 403);
    if (treasury.agentId) {
      const [current] = await db()
        .select({ state: schema.agents.state, deletedAt: schema.agents.deletedAt })
        .from(schema.agents)
        .where(eq(schema.agents.id, treasury.agentId));
      if (current && !current.deletedAt && current.state !== "stopped")
        return refuse("treasury-has-agent", 409);
    }
    treasuryId = treasury.id;
  }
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
        ...(draft.kind === "smart_dca" && draft.dca ? { dca: draft.dca } : {}),
        ...(draft.kind === "order_manager" && draft.orders ? { orders: draft.orders } : {}),
        ...(draft.kind === "liquidation_guardian" && draft.guardian ? { guardian: draft.guardian } : {}),
        ...(draft.kind === "treasury" && draft.treasury ? { treasury: draft.treasury } : {}),
      },
    })
    .returning({ id: schema.agents.id });
  if (!row) return refuse("unavailable", 503);
  // Publishing attaches it: the treasury's page shows it, and it goes live once its account and topic are made.
  if (treasuryId)
    await db()
      .update(schema.treasuries)
      .set({ agentId: row.id, updatedAt: new Date() })
      .where(eq(schema.treasuries.id, treasuryId));
  return { id: row.id };
}

/** The draft fields an existing agent was made with: what Copy fills in (not memory, picture or name, A6). */
export function draftOf(row: AgentRow): Partial<AgentDraft> {
  const s = row.settings as {
    inputs?: Record<string, unknown>;
    dca?: AgentDraft["dca"];
    orders?: AgentDraft["orders"];
    guardian?: AgentDraft["guardian"];
    treasury?: AgentDraft["treasury"];
  };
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
    ...(s.dca ? { dca: s.dca } : {}),
    ...(s.orders ? { orders: s.orders } : {}),
    ...(s.guardian ? { guardian: s.guardian } : {}),
    ...(s.treasury ? { treasury: s.treasury } : {}),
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
export async function controlAgent(
  row: AgentRow,
  input: unknown,
  known?: readonly Owner[],
): Promise<{ ok: true } | Refusal> {
  const parsed = controlSchema.safeParse(input);
  if (!parsed.success) return refuse("bad-request");
  const owner = await ownerOf(row, known);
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
      // A Treasury agent only ever proposes; the owners' signatures are its autonomy (R45).
      if (row.kind === "treasury" && body.autonomy !== "ask") return refuse("kind-treasury-autonomy", 409);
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
  /** For Smart DCA and the Order manager: the contract their USDC limit is for, and what the owner set on it. */
  job: JobBudget | null;
}

export type JobBudget =
  | {
      kind: "smart_dca";
      spender: { id: EntityId; address: Hex };
      /** The owner's plan for this agent, once opened. */
      plan: DcaPlanSnapshot | null;
      /** Tinybars one backstop run reserves (the deposit at open is this × the runs the owner pays ahead). */
      reserveTinybars: number;
    }
  | {
      kind: "order_manager";
      spender: { id: EntityId; address: Hex };
      grant: { perOrderUsd: number; untilS: number };
      creditHbar: number;
    }
  | {
      kind: "liquidation_guardian";
      spender: { id: EntityId; address: Hex };
      /** The owner's guard on MorphoGuardian, whichever agent it names. */
      guard: GuardSnapshot | null;
      /** WHBAR the owner holds and lets the guardian take, for top-ups. */
      whbarHeld: number;
      whbarAllowed: number;
      whbarAssociated: boolean;
    };

const JOB_KINDS = new Set(["smart_dca", "order_manager", "liquidation_guardian"]);

/** The agent's budget as the chain has it: the owner's allowance and the agent's `AgentPolicy` row. */
export async function readBudget(row: AgentRow): Promise<Budget | null> {
  const deployment = currentDeployment(row.net);
  if (!deployment) return null;
  if (JOB_KINDS.has(row.kind)) return readJobBudget(row);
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
    job: null,
  };
}

/**
 * A Smart DCA, Order manager or Liquidation guardian agent's budget: the owner's USDC limit for its own contract
 * (DcaScheduler, the order vault or MorphoGuardian, never the House vault), and the plan, grant or guard the owner
 * signed there; live when that lets it act.
 */
async function readJobBudget(row: AgentRow): Promise<Budget | null> {
  const deployment = currentDeployment(row.net);
  const jobs = JOBS[row.net];
  const guardian = BORROW[row.net]?.guardian ?? null;
  const isGuardian = row.kind === "liquidation_guardian";
  if (!deployment || (isGuardian ? !guardian : !jobs)) return null;
  const usdc = NETWORK_CONFIG[row.net].usdc;
  const whbar = NETWORK_CONFIG[row.net].whbar;
  const dca = row.kind === "smart_dca";
  const spender = isGuardian
    ? (guardian as NonNullable<typeof guardian>)
    : dca
      ? (jobs as NonNullable<typeof jobs>).DcaScheduler
      : (jobs as NonNullable<typeof jobs>).OrderVault;
  const owner = row.ownerEvm as Hex | null;
  const agent = row.evmAddress as Hex | null;
  const limits = row.limits as Partial<AgentDraft["limits"]>;
  const allowance = await tokenAllowance(row.net, row.ownerAccount as EntityId, spender.id, usdc).catch(
    () => 0,
  );
  let job: JobBudget;
  let live = false;
  if (isGuardian) {
    const [guard, whbarRel, whbarAllowed] = await Promise.all([
      owner ? readGuard(row.net, owner).catch(() => null) : Promise.resolve(null),
      tokenRelationship(row.net, row.ownerAccount as EntityId, whbar).catch(() => null),
      tokenAllowance(row.net, row.ownerAccount as EntityId, spender.id, whbar).catch(() => 0),
    ]);
    live = guard !== null && !!agent && guard.agent.toLowerCase() === agent.toLowerCase() && guardLive(guard);
    job = {
      kind: "liquidation_guardian",
      spender: { id: spender.id, address: spender.address },
      guard,
      whbarHeld: (whbarRel?.balance ?? 0) / 1e8,
      whbarAllowed: whbarAllowed / 1e8,
      whbarAssociated: whbarRel !== null,
    };
  } else if (dca) {
    const jobsOk = jobs as NonNullable<typeof jobs>;
    const known = (row.settings as { dcaPlanId?: number }).dcaPlanId ?? null;
    const planId =
      known ?? (owner && agent ? await findDcaPlan(row.net, agent, owner).catch(() => null) : null);
    const plan = planId ? planSnapshot(row.net, planId, await readDcaPlan(row.net, planId)) : null;
    live = plan?.active === true;
    job = {
      kind: "smart_dca",
      spender: { id: spender.id, address: spender.address },
      plan,
      reserveTinybars: DCA_RULES.backstopGas * jobsOk.reserveGasPrice,
    };
  } else {
    const grant = owner && agent ? await readGrant(row.net, owner, agent).catch(() => null) : null;
    live = grant !== null && grantLive(grant);
    job = {
      kind: "order_manager",
      spender: { id: spender.id, address: spender.address },
      grant: { perOrderUsd: grant?.perOrderUsd ?? 0, untilS: grant?.untilS ?? 0 },
      creditHbar: grant?.creditHbar ?? 0,
    };
  }
  return {
    allowanceUsd: allowance / USDC,
    perTradeUsd: Number(limits.perTradeUsd ?? 0),
    perDayUsd: Number(limits.perDayUsd ?? 0),
    spentTodayUsd: 0,
    assets: ["HBAR"] as Budget["assets"],
    cadences: [],
    expiresDay: Number(limits.expiresDay ?? 0),
    live,
    vault: {
      id: deployment.contracts.HouseVault.id as EntityId,
      address: deployment.contracts.HouseVault.address as Hex,
    },
    policy: {
      id: deployment.contracts.AgentPolicy.id as EntityId,
      address: deployment.contracts.AgentPolicy.address as Hex,
    },
    usdc,
    job,
  };
}

async function policyLive(row: AgentRow): Promise<boolean> {
  // A Smart DCA agent is live on its open plan, an Order manager on its grant, a guardian on its guard; none uses
  // AgentPolicy.
  if (JOB_KINDS.has(row.kind)) return (await readJobBudget(row).catch(() => null))?.live === true;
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
export async function editMemory(
  row: AgentRow,
  input: unknown,
  known?: readonly Owner[],
): Promise<{ ok: true } | Refusal> {
  const parsed = memorySchema.safeParse(input);
  if (!parsed.success) return refuse("bad-request");
  const owner = await ownerOf(row, known);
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
  known?: readonly Owner[],
): Promise<{ state: string } | Refusal> {
  const owner = await ownerOf(row, known);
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
