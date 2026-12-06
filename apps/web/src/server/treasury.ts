import {
  type CancelBy,
  type EntityId,
  NETWORK_CONFIG,
  type Network,
  ownersSigned,
  type ProposalMove,
  type ProposalSignature,
  type ProposalState,
  proposalStateOf,
  type TreasuryCreate,
  type TreasuryOwner,
} from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import {
  accountInfo,
  createdEntity,
  createdSchedule,
  decodeMove,
  jobPrices,
  jobsOf,
  mirrorGet,
  readSchedule,
  scheduledResult,
  treasuryKey,
} from "@kakehiki/hedera";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { type AgentView, agentRow, toView } from "./agents";
import { db } from "./db";

/*
 * Treasuries on the server (acceptance/S06.md): nothing here signs. A treasury is listed only once the mirror shows
 * the created account's key is exactly its owners at its threshold; a proposal only once its schedule is on the
 * mirror with the treasury as payer, and its move is decoded from the schedule's own body. Waiting proposals are read
 * back from the mirror whenever they're shown, and settle for good once executed, expired or cancelled.
 */

type TreasuryRow = typeof schema.treasuries.$inferSelect;
type ProposalRow = typeof schema.treasuryProposals.$inferSelect;

export type OwnerCheck =
  | { ok: true; owner: TreasuryOwner; evmAddress: string | null }
  | { ok: false; why: "not-found" | "key-list" | "hollow" | "other-key" };

const ownerAccountSchema = z.object({
  account: z.string(),
  evm_address: z.string().nullable().optional(),
  key: z.object({ _type: z.string(), key: z.string() }).nullable(),
});

/** Can this account hold a seat: it exists and has one ECDSA or Ed25519 key (a key list or hollow account can't). */
export async function checkOwner(net: Network, accountId: EntityId): Promise<OwnerCheck> {
  const found = await mirrorGet(net, `/accounts/${accountId}?transactions=false`, ownerAccountSchema);
  if (!found) return { ok: false, why: "not-found" };
  if (!found.key) return { ok: false, why: "hollow" };
  if (found.key._type === "ProtobufEncoded") return { ok: false, why: "key-list" };
  if (found.key._type !== "ED25519" && found.key._type !== "ECDSA_SECP256K1")
    return { ok: false, why: "other-key" };
  return {
    ok: true,
    owner: { accountId, keyType: found.key._type, key: found.key.key.toLowerCase() },
    evmAddress: found.evm_address ?? null,
  };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reads until the mirror has caught up (a few seconds behind consensus), or gives up after ~12 s. */
async function mirrored<T>(read: () => Promise<T | null>): Promise<T | null> {
  for (let i = 0; i < 8; i++) {
    const value = await read().catch(() => null);
    if (value) return value;
    await wait(1_500);
  }
  return null;
}

export type RegisterError =
  | "not-mirrored"
  | "failed"
  | "not-an-owner"
  | "owner-check"
  | "key-mismatch"
  | "bad-cancel"
  | "exists";

/**
 * Lists a treasury the connected wallet just created: the created account's key on the mirror must be exactly these
 * owners' keys at this threshold, and whoever paid must hold a seat. The chain is the proof; no session needed.
 */
export async function registerTreasury(
  input: TreasuryCreate,
): Promise<{ ok: true; accountId: EntityId } | { ok: false; error: RegisterError; detail?: string }> {
  const { net, txId } = input;
  const payer = txId.split("@")[0] as EntityId;
  if (!input.owners.includes(payer)) return { ok: false, error: "not-an-owner" };
  if (input.cancelBy !== "app" && !input.owners.includes(input.cancelBy))
    return { ok: false, error: "bad-cancel" };
  if (input.threshold > input.owners.length) return { ok: false, error: "key-mismatch" };
  const created = await mirrored(() => createdEntity(net, txId));
  if (!created) return { ok: false, error: "not-mirrored" };
  if (created.result !== "SUCCESS" || !created.entity)
    return { ok: false, error: "failed", detail: created.result };
  const accountId = created.entity;

  const checks = await Promise.all(input.owners.map((o) => checkOwner(net, o)));
  const owners: TreasuryOwner[] = [];
  for (const [i, c] of checks.entries()) {
    if (!c.ok) return { ok: false, error: "owner-check", detail: `${input.owners[i]}: ${c.why}` };
    owners.push(c.owner);
  }
  const key = await mirrored(() => treasuryKey(net, accountId));
  const want = new Set(owners.map((o) => o.key));
  if (
    !key ||
    key.threshold !== input.threshold ||
    key.keys.length !== owners.length ||
    !key.keys.every((k) => want.has(k.toLowerCase()))
  )
    return { ok: false, error: "key-mismatch" };

  const inserted = await db()
    .insert(schema.treasuries)
    .values({
      net,
      accountId,
      name: input.name,
      owners,
      threshold: input.threshold,
      cancelBy: input.cancelBy,
      createdBy: payer,
      createTx: txId,
    })
    .onConflictDoNothing()
    .returning({ id: schema.treasuries.id });
  if (!inserted.length) return { ok: false, error: "exists" };
  return { ok: true, accountId };
}

export interface ProposalView {
  scheduleId: EntityId;
  move: ProposalMove;
  memo: string;
  proposedBy: EntityId;
  /** When the Treasury agent proposed it: its decision's number on its topic. */
  agentId: string | null;
  decisionSeq: number | null;
  createTx: string;
  quote: { usdPerHbar: number; atMs: number } | null;
  expiresAtMs: number;
  createdAtMs: number;
  state: ProposalState;
  signers: ProposalSignature[];
  /** The scheduled move's own consensus timestamp (its HashScan link) and result, once it ran. */
  executedAtMs: number | null;
  executedTs: string | null;
  result: string | null;
  cancelAskedBy: string | null;
  cancelledBy: string | null;
}

function proposalView(row: ProposalRow): ProposalView {
  return {
    scheduleId: row.scheduleId as EntityId,
    move: row.move,
    memo: row.memo,
    proposedBy: row.proposedBy as EntityId,
    agentId: row.agentId,
    decisionSeq: row.decisionSeq,
    createTx: row.createTx,
    quote: row.quote ?? null,
    expiresAtMs: row.expiresAt.getTime(),
    createdAtMs: row.createdAt.getTime(),
    state: row.state,
    signers: row.signers,
    executedAtMs: row.executedAt?.getTime() ?? null,
    executedTs: row.executedTs,
    result: row.result,
    cancelAskedBy: row.cancelAskedBy,
    cancelledBy: row.cancelledBy,
  };
}

/**
 * A waiting proposal read back from the mirror: who has signed, and whether it ran, failed, expired or was cancelled.
 * Only a change is written.
 */
export async function refreshProposal(
  row: ProposalRow,
  owners: readonly TreasuryOwner[],
): Promise<ProposalRow> {
  if (row.state !== "waiting") return row;
  const view = await readSchedule(row.net, row.scheduleId).catch(() => null);
  if (!view) return row;
  const ran =
    view.executedAtS !== null ? await scheduledResult(row.net, row.createTx).catch(() => null) : null;
  // Executed on the schedule but the inner record not mirrored yet: wait for it rather than guess its result.
  if (view.executedAtS !== null && !ran) return row;
  const state = proposalStateOf(
    {
      executedAtS: view.executedAtS,
      deleted: view.deleted,
      expiresAtS: view.expiresAtS,
      innerResult: ran?.result ?? null,
    },
    Date.now() / 1000,
  );
  const signers: ProposalSignature[] = ownersSigned(owners, view.signers, view.evmSigners).map((s) => ({
    accountId: s.owner.accountId,
    atS: s.atS,
    via: s.via,
  }));
  const changed =
    state !== row.state ||
    JSON.stringify(signers) !== JSON.stringify(row.signers) ||
    (ran && !row.executedTs);
  if (!changed) return row;
  const patch = {
    state,
    signers,
    executedAt: view.executedAtS !== null ? new Date(view.executedAtS * 1000) : null,
    executedTs: ran?.consensusTs ?? null,
    result: ran?.result ?? null,
    updatedAt: new Date(),
  };
  const [updated] = await db()
    .update(schema.treasuryProposals)
    .set(patch)
    .where(eq(schema.treasuryProposals.id, row.id))
    .returning();
  // An owner change that ran: the treasury's seats follow its new key, as the mirror will show it.
  if (state === "executed" && row.move.kind === "owners" && row.move.accounts) {
    await db()
      .update(schema.treasuries)
      .set({ owners: row.move.accounts, threshold: row.move.threshold, updatedAt: new Date() })
      .where(eq(schema.treasuries.id, row.treasuryId));
  }
  return updated ?? { ...row, ...patch };
}

export interface TreasuryView {
  net: Network;
  accountId: EntityId;
  name: string;
  owners: TreasuryOwner[];
  threshold: number;
  cancelBy: CancelBy;
  createdBy: EntityId;
  createTx: string;
  createdAtMs: number;
  balances: { tinybars: string; usdcUnits: string | null; usdPerHbar: number | null };
  proposals: ProposalView[];
  agent: AgentView | null;
}

const tokensSchema = z.object({ tokens: z.array(z.object({ token_id: z.string(), balance: z.number() })) });

async function balancesOf(net: Network, accountId: EntityId): Promise<TreasuryView["balances"]> {
  const jobs = jobsOf(net);
  const [info, tokens, prices] = await Promise.all([
    accountInfo(net, accountId),
    mirrorGet(net, `/accounts/${accountId}/tokens?token.id=${NETWORK_CONFIG[net].usdc}`, tokensSchema),
    jobs ? jobPrices(net, jobs).catch(() => null) : Promise.resolve(null),
  ]);
  const usdc = tokens?.tokens.find((t) => t.token_id === NETWORK_CONFIG[net].usdc);
  return {
    tinybars: String(info?.tinybars ?? 0),
    usdcUnits: usdc ? String(usdc.balance) : null,
    usdPerHbar: prices?.oraclePrice ?? null,
  };
}

async function treasuryRow(net: Network, accountId: string): Promise<TreasuryRow | null> {
  const [row] = await db()
    .select()
    .from(schema.treasuries)
    .where(and(eq(schema.treasuries.net, net), eq(schema.treasuries.accountId, accountId)));
  return row ?? null;
}

async function proposalsOf(treasury: TreasuryRow, limit = 50): Promise<ProposalRow[]> {
  const rows = await db()
    .select()
    .from(schema.treasuryProposals)
    .where(eq(schema.treasuryProposals.treasuryId, treasury.id))
    .orderBy(desc(schema.treasuryProposals.createdAt))
    .limit(limit);
  return Promise.all(rows.map((r) => refreshProposal(r, treasury.owners)));
}

/** One treasury with its balances, every proposal (waiting ones read back from the mirror now) and its agent. */
export async function readTreasury(net: Network, accountId: string): Promise<TreasuryView | null> {
  const row = await treasuryRow(net, accountId);
  if (!row) return null;
  const [balances, proposals, agent] = await Promise.all([
    balancesOf(net, row.accountId as EntityId),
    proposalsOf(row),
    row.agentId ? agentRow(row.agentId) : Promise.resolve(null),
  ]);
  return {
    net,
    accountId: row.accountId as EntityId,
    name: row.name,
    owners: row.owners,
    threshold: row.threshold,
    cancelBy: row.cancelBy,
    createdBy: row.createdBy as EntityId,
    createTx: row.createTx,
    createdAtMs: row.createdAt.getTime(),
    balances,
    proposals: proposals.map(proposalView),
    agent: agent && !agent.deletedAt ? toView(agent) : null,
  };
}

export interface TreasuryCard {
  accountId: EntityId;
  name: string;
  owners: number;
  threshold: number;
  balances: TreasuryView["balances"];
  waiting: number;
  /** Waiting proposals this account hasn't signed: what "Needs you" counts. */
  needsYou: number;
  agentId: string | null;
}

/** The treasuries `account` holds a seat in, with balances and how many proposals wait (and wait on them). */
export async function listTreasuries(net: Network, account: EntityId): Promise<TreasuryCard[]> {
  const rows = await db()
    .select()
    .from(schema.treasuries)
    .where(
      and(
        eq(schema.treasuries.net, net),
        sql`${schema.treasuries.owners} @> ${JSON.stringify([{ accountId: account }])}::jsonb`,
      ),
    )
    .orderBy(desc(schema.treasuries.createdAt));
  return Promise.all(
    rows.map(async (row) => {
      const [balances, proposals] = await Promise.all([
        balancesOf(net, row.accountId as EntityId),
        proposalsOf(row, 20),
      ]);
      const waiting = proposals.filter((p) => p.state === "waiting");
      return {
        accountId: row.accountId as EntityId,
        name: row.name,
        owners: row.owners.length,
        threshold: row.threshold,
        balances,
        waiting: waiting.length,
        needsYou: waiting.filter((p) => !p.signers.some((s) => s.accountId === account)).length,
        agentId: row.agentId,
      };
    }),
  );
}

/** The account behind each key of an owner change: a current owner's, or one of the accounts the proposer named. */
async function ownersOfKeys(
  net: Network,
  keys: readonly string[],
  current: readonly TreasuryOwner[],
  named: readonly EntityId[],
): Promise<TreasuryOwner[] | undefined> {
  const checked = await Promise.all(named.slice(0, 8).map((a) => checkOwner(net, a)));
  const pool = [...current, ...checked.flatMap((c) => (c.ok ? [c.owner] : []))];
  const out: TreasuryOwner[] = [];
  for (const key of keys) {
    const owner = pool.find((o) => o.key.toLowerCase() === key.toLowerCase());
    if (!owner) return undefined;
    out.push(owner);
  }
  return out;
}

export type ProposeError = "no-treasury" | "not-mirrored" | "failed" | "wrong-payer" | "exists";

/**
 * Records a proposal an owner just made: its schedule must be on the mirror with this treasury as payer; what it does
 * is decoded from its body (an unrecognised move is still listed, as "Unrecognised · don't sign").
 */
export async function registerProposal(
  net: Network,
  treasuryAccount: string,
  txId: string,
  /** For an owner change: the accounts the new key list is made of (each checked against its key here). */
  newOwners: readonly EntityId[] = [],
): Promise<{ ok: true; scheduleId: EntityId } | { ok: false; error: ProposeError; detail?: string }> {
  const treasury = await treasuryRow(net, treasuryAccount);
  if (!treasury) return { ok: false, error: "no-treasury" };
  const created = await mirrored(() => createdSchedule(net, txId));
  if (!created) return { ok: false, error: "not-mirrored" };
  if (created.result !== "SUCCESS" || !created.scheduleId)
    return { ok: false, error: "failed", detail: created.result };
  const view = await mirrored(() => readSchedule(net, created.scheduleId as string));
  if (!view) return { ok: false, error: "not-mirrored" };
  if (view.payer !== treasury.accountId) return { ok: false, error: "wrong-payer" };
  let move = decodeMove(net, treasury.accountId as EntityId, view.body);
  if (move.kind === "owners")
    move = { ...move, accounts: await ownersOfKeys(net, move.keys, treasury.owners, newOwners) };
  const jobs = jobsOf(net);
  const prices = move.kind === "swap" && jobs ? await jobPrices(net, jobs).catch(() => null) : null;
  const inserted = await db()
    .insert(schema.treasuryProposals)
    .values({
      net,
      treasuryId: treasury.id,
      scheduleId: view.scheduleId,
      move,
      memo: view.memo,
      proposedBy: view.creator,
      createTx: txId,
      quote: prices ? { usdPerHbar: prices.oraclePrice, atMs: view.createdAtS * 1000 } : null,
      expiresAt: new Date(view.expiresAtS * 1000),
      signers: ownersSigned(treasury.owners, view.signers, view.evmSigners).map((s) => ({
        accountId: s.owner.accountId,
        atS: s.atS,
        via: s.via,
      })),
    })
    .onConflictDoNothing()
    .returning({ id: schema.treasuryProposals.id });
  if (!inserted.length) return { ok: false, error: "exists" };
  return { ok: true, scheduleId: view.scheduleId };
}

export type CancelError = "no-proposal" | "not-owner" | "not-app" | "settled";

/**
 * An owner asks the app to cancel a waiting proposal: allowed when the treasury left cancelling to the app; the
 * worker signs the delete with the app's cancel key and records who asked.
 */
export async function askCancel(
  net: Network,
  treasuryAccount: string,
  scheduleId: string,
  by: EntityId,
): Promise<{ ok: true } | { ok: false; error: CancelError }> {
  const treasury = await treasuryRow(net, treasuryAccount);
  if (!treasury) return { ok: false, error: "no-proposal" };
  if (!treasury.owners.some((o) => o.accountId === by)) return { ok: false, error: "not-owner" };
  if (treasury.cancelBy !== "app") return { ok: false, error: "not-app" };
  const [row] = await db()
    .select()
    .from(schema.treasuryProposals)
    .where(
      and(
        eq(schema.treasuryProposals.treasuryId, treasury.id),
        eq(schema.treasuryProposals.scheduleId, scheduleId),
      ),
    );
  if (!row) return { ok: false, error: "no-proposal" };
  const fresh = await refreshProposal(row, treasury.owners);
  if (fresh.state !== "waiting") return { ok: false, error: "settled" };
  await db()
    .update(schema.treasuryProposals)
    .set({ cancelAskedBy: by, updatedAt: new Date() })
    .where(eq(schema.treasuryProposals.id, row.id));
  return { ok: true };
}
