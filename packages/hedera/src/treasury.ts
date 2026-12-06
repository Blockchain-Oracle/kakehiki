import { proto } from "@hiero-ledger/proto";
import {
  type EntityId,
  entityIdToEvmAddress,
  evmAddressToEntityId,
  NETWORK_CONFIG,
  type Network,
  ownersSigned,
  type ProposalMove,
  type ProposalSignature,
  type ProposalState,
  proposalStateOf,
  type TreasuryOwner,
} from "@kakehiki/core";
import { decodeFunctionData, type Hex, isAddressEqual } from "viem";
import { z } from "zod";
import { accountByEvmAddress, mirrorGet } from "./mirror";
import { saucerRouterAbi } from "./saucerswap";

/*
 * Treasuries on the mirror node (acceptance/S06.md): an account's threshold key, a schedule's signatures and state,
 * and what a schedule would do, decoded from its own body. A proposal is only ever described from these bytes: a
 * shape we don't make reads as "unknown" and can't be approved here.
 */

const hex = (bytes: Uint8Array | null | undefined) => (bytes ? Buffer.from(bytes).toString("hex") : "");
const idOf = (a: proto.IAccountID | null | undefined): EntityId | null =>
  a && a.accountNum !== undefined && a.accountNum !== null
    ? (`${Number(a.shardNum ?? 0)}.${Number(a.realmNum ?? 0)}.${Number(a.accountNum)}` as EntityId)
    : null;
const tokenIdOf = (t: proto.ITokenID | null | undefined): string | null =>
  t?.tokenNum !== undefined && t.tokenNum !== null
    ? `${Number(t.shardNum ?? 0)}.${Number(t.realmNum ?? 0)}.${Number(t.tokenNum)}`
    : null;
const contractIdOf = (c: proto.IContractID | null | undefined): string | null =>
  c?.contractNum !== undefined && c.contractNum !== null
    ? `${Number(c.shardNum ?? 0)}.${Number(c.realmNum ?? 0)}.${Number(c.contractNum)}`
    : null;
const big = (v: unknown): bigint => BigInt(String(v ?? 0));

/** A single key's raw public key, hex; null for anything else (a list, a contract). */
function singleKey(k: proto.IKey | null | undefined): string | null {
  if (k?.ed25519?.length) return hex(k.ed25519);
  if (k?.ECDSASecp256k1?.length) return hex(k.ECDSASecp256k1);
  return null;
}

/** A threshold key's members and threshold, or null when the key isn't one threshold list of single keys. */
export function thresholdOf(k: proto.IKey | null | undefined): { threshold: number; keys: string[] } | null {
  const list = k?.thresholdKey;
  if (!list?.keys?.keys?.length || !list.threshold) return null;
  const keys = list.keys.keys.map(singleKey);
  if (keys.some((x) => x === null)) return null;
  return { threshold: list.threshold, keys: keys as string[] };
}

const accountKeySchema = z.object({
  key: z.object({ _type: z.string(), key: z.string() }).nullable(),
  max_automatic_token_associations: z.number().optional(),
  receiver_sig_required: z.boolean().nullable().optional(),
});

/** A treasury account's threshold key as the mirror node shows it (a `ProtobufEncoded` key list), or null. */
export async function treasuryKey(
  network: Network,
  account: EntityId,
): Promise<{ threshold: number; keys: string[]; autoAssociations: number } | null> {
  const found = await mirrorGet(network, `/accounts/${account}`, accountKeySchema);
  // biome-ignore lint/complexity/useOptionalChain: the explicit check narrows `found.key` for the decode below
  if (!found?.key || found.key._type !== "ProtobufEncoded") return null;
  const t = thresholdOf(proto.Key.decode(Buffer.from(found.key.key, "hex")));
  return t ? { ...t, autoAssociations: found.max_automatic_token_associations ?? 0 } : null;
}

const scheduleSchema = z.object({
  schedule_id: z.string(),
  creator_account_id: z.string(),
  payer_account_id: z.string(),
  deleted: z.boolean(),
  executed_timestamp: z.string().nullable(),
  expiration_time: z.string().nullable(),
  consensus_timestamp: z.string(),
  memo: z.string().default(""),
  transaction_body: z.string(),
  wait_for_expiry: z.boolean().optional(),
  admin_key: z.object({ _type: z.string(), key: z.string() }).nullable().optional(),
  signatures: z
    .array(z.object({ public_key_prefix: z.string(), type: z.string(), consensus_timestamp: z.string() }))
    .default([]),
});

export interface ScheduleView {
  scheduleId: EntityId;
  creator: EntityId;
  payer: EntityId;
  deleted: boolean;
  executedAtS: number | null;
  /** Unix seconds; a schedule made without one expires 30 minutes after creation (HIP-423). */
  expiresAtS: number;
  createdAtS: number;
  memo: string;
  /** Public keys (hex) that have signed and when, the create's own signatures included. */
  signers: { key: string; atS: number }[];
  /**
   * Accounts that signed from an EVM wallet by HIP-755 (`signSchedule()` sent to the schedule's address): the mirror
   * doesn't add these to `signatures`, so they are read from the EVM calls made to the schedule.
   */
  evmSigners: { accountId: EntityId; atS: number; hash: string }[];
  body: string;
}

/** `signSchedule()`'s selector (HIP-755, IHRC755). */
export const SIGN_SCHEDULE_SELECTOR = "0x06d15889";

const scheduleCallsSchema = z.object({
  results: z
    .array(
      z.object({
        from: z.string(),
        function_parameters: z.string().nullable().optional(),
        error_message: z.string().nullable().optional(),
        timestamp: z.string(),
        hash: z.string(),
      }),
    )
    .default([]),
});

async function evmSignersOf(network: Network, scheduleId: string): Promise<ScheduleView["evmSigners"]> {
  const calls = await mirrorGet(
    network,
    `/contracts/${scheduleId}/results?limit=25&order=asc`,
    scheduleCallsSchema,
  );
  const signers: ScheduleView["evmSigners"] = [];
  for (const c of calls?.results ?? []) {
    if (c.error_message || !c.function_parameters?.toLowerCase().startsWith(SIGN_SCHEDULE_SELECTOR)) continue;
    const from = c.from as Hex;
    const accountId = evmAddressToEntityId(from) ?? (await accountByEvmAddress(network, from));
    if (accountId && !signers.some((x) => x.accountId === accountId)) {
      signers.push({ accountId, atS: Number(c.timestamp), hash: c.hash });
    }
  }
  return signers;
}

/** A schedule as the mirror node shows it now, or null while it hasn't seen it. */
export async function readSchedule(network: Network, scheduleId: string): Promise<ScheduleView | null> {
  const s = await mirrorGet(network, `/schedules/${scheduleId}`, scheduleSchema);
  if (!s) return null;
  const createdAtS = Number(s.consensus_timestamp);
  const evmSigners = await evmSignersOf(network, scheduleId).catch(() => []);
  return {
    scheduleId: s.schedule_id as EntityId,
    creator: s.creator_account_id as EntityId,
    payer: s.payer_account_id as EntityId,
    deleted: s.deleted,
    executedAtS: s.executed_timestamp ? Number(s.executed_timestamp) : null,
    expiresAtS: s.expiration_time ? Number(s.expiration_time) : createdAtS + 1_800,
    createdAtS,
    memo: s.memo,
    signers: s.signatures.map((x) => ({
      key: Buffer.from(x.public_key_prefix, "base64").toString("hex"),
      atS: Number(x.consensus_timestamp),
    })),
    evmSigners,
    body: s.transaction_body,
  };
}

const scheduledTxSchema = z.object({
  transactions: z.array(
    z.object({ result: z.string(), consensus_timestamp: z.string(), scheduled: z.boolean().optional() }),
  ),
});

/**
 * What became of the move itself once the network ran it: the scheduled transaction's result and consensus
 * timestamp (its HashScan link), read by the create's transaction id. A schedule's own "executed" says only that it
 * ran, not that the swap inside it succeeded.
 */
export async function scheduledResult(
  network: Network,
  createTxId: string,
): Promise<{ result: string; consensusTs: string } | null> {
  const [account, validStart] = createTxId.split("@");
  if (!account || !validStart) return null;
  const found = await mirrorGet(
    network,
    `/transactions/${account}-${validStart.replace(".", "-")}?scheduled=true`,
    scheduledTxSchema,
  );
  const tx = found?.transactions.find((t) => t.scheduled !== false) ?? found?.transactions[0];
  return tx ? { result: tx.result, consensusTs: tx.consensus_timestamp } : null;
}

/** What changed on a waiting proposal since it was last read: its state, its owners' signatures, how it ran. */
export interface ProposalChange {
  state: ProposalState;
  signers: ProposalSignature[];
  executedAt: Date | null;
  executedTs: string | null;
  result: string | null;
}

/**
 * A waiting proposal read back from the mirror: its schedule's state and signatures, and once executed, the inner
 * transaction's result. Null when nothing changed, or when it ran but its inner record isn't mirrored yet (it waits
 * for that rather than guess the result). Shared by the pages and the worker, so both settle a proposal the same way.
 */
export async function proposalChange(
  network: Network,
  row: {
    scheduleId: string;
    createTx: string;
    state: ProposalState;
    signers: readonly ProposalSignature[];
    executedTs: string | null;
  },
  owners: readonly TreasuryOwner[],
  nowS = Date.now() / 1000,
): Promise<ProposalChange | null> {
  if (row.state !== "waiting") return null;
  const view = await readSchedule(network, row.scheduleId).catch(() => null);
  if (!view) return null;
  const ran =
    view.executedAtS !== null ? await scheduledResult(network, row.createTx).catch(() => null) : null;
  if (view.executedAtS !== null && !ran) return null;
  const state = proposalStateOf(
    {
      executedAtS: view.executedAtS,
      deleted: view.deleted,
      expiresAtS: view.expiresAtS,
      innerResult: ran?.result ?? null,
    },
    nowS,
  );
  const signers: ProposalSignature[] = ownersSigned(owners, view.signers, view.evmSigners).map((s) => ({
    accountId: s.owner.accountId as EntityId,
    atS: s.atS,
    via: s.via,
  }));
  const changed =
    state !== row.state ||
    JSON.stringify(signers) !== JSON.stringify(row.signers) ||
    (ran !== null && !row.executedTs);
  if (!changed) return null;
  return {
    state,
    signers,
    executedAt: view.executedAtS !== null ? new Date(view.executedAtS * 1000) : null,
    executedTs: ran?.consensusTs ?? null,
    result: ran?.result ?? null,
  };
}

const createTxSchema = z.object({
  transactions: z.array(z.object({ result: z.string(), entity_id: z.string().nullable(), name: z.string() })),
});

/** The schedule a `ScheduleCreate` made (its result and id), once the mirror shows it. */
export async function createdSchedule(
  network: Network,
  txId: string,
): Promise<{ result: string; scheduleId: EntityId | null } | null> {
  const [account, validStart] = txId.split("@");
  if (!account || !validStart) return null;
  const found = await mirrorGet(
    network,
    `/transactions/${account}-${validStart.replace(".", "-")}`,
    createTxSchema,
  );
  const tx = found?.transactions.find((t) => t.name === "SCHEDULECREATE") ?? found?.transactions[0];
  if (!tx) return null;
  return { result: tx.result, scheduleId: (tx.entity_id as EntityId | null) ?? null };
}

/**
 * The move a schedule would make for `treasury`, decoded from its `SchedulableTransactionBody`. Only the shapes this
 * app makes are recognised, each checked field by field: the treasury pays and is the only account debited; a swap is
 * the router's multicall with exactly our calls and the treasury as the one who receives; an allowance is USDC to the
 * router; an owner change replaces the treasury's key with one threshold list and nothing else.
 */
export function decodeMove(network: Network, treasury: EntityId, bodyBase64: string): ProposalMove {
  const config = NETWORK_CONFIG[network];
  let body: proto.SchedulableTransactionBody;
  try {
    body = proto.SchedulableTransactionBody.decode(Buffer.from(bodyBase64, "base64"));
  } catch {
    return { kind: "unknown", why: "Its body doesn't decode" };
  }
  const unknown = (why: string): ProposalMove => ({ kind: "unknown", why });
  const treasuryEvm = entityIdToEvmAddress(treasury);

  if (body.cryptoTransfer) {
    const hbar = body.cryptoTransfer.transfers?.accountAmounts ?? [];
    const tokens = body.cryptoTransfer.tokenTransfers ?? [];
    if (hbar.length && tokens.length) return unknown("It moves HBAR and tokens at once");
    if (hbar.length) {
      if (hbar.length !== 2) return unknown("It moves HBAR between more than two accounts");
      const from = hbar.find((a) => big(a.amount) < 0n);
      const to = hbar.find((a) => big(a.amount) > 0n);
      if (!from || !to || idOf(from.accountID) !== treasury || from.isApproval)
        return unknown("The HBAR doesn't come from this treasury");
      const toId = idOf(to.accountID);
      if (!toId || big(to.amount) !== -big(from.amount)) return unknown("Its HBAR amounts don't balance");
      return { kind: "hbar", to: toId, tinybars: big(to.amount).toString() };
    }
    if (tokens.length !== 1) return unknown("It moves more than one token");
    const t = tokens[0] as proto.ITokenTransferList;
    if (tokenIdOf(t.token) !== config.usdc) return unknown("It moves a token other than USDC");
    const amounts = t.transfers ?? [];
    if (amounts.length !== 2 || t.nftTransfers?.length)
      return unknown("It moves USDC between more than two accounts");
    const from = amounts.find((a) => big(a.amount) < 0n);
    const to = amounts.find((a) => big(a.amount) > 0n);
    if (!from || !to || idOf(from.accountID) !== treasury || from.isApproval)
      return unknown("The USDC doesn't come from this treasury");
    const toId = idOf(to.accountID);
    if (!toId || big(to.amount) !== -big(from.amount)) return unknown("Its USDC amounts don't balance");
    return { kind: "usdc", to: toId, units: big(to.amount).toString() };
  }

  if (body.contractCall) {
    const call = body.contractCall;
    if (contractIdOf(call.contractID) !== config.saucerswap.v2SwapRouter)
      return unknown("It calls a contract other than SaucerSwap's router");
    let calls: readonly Hex[];
    try {
      const outer = decodeFunctionData({
        abi: saucerRouterAbi,
        data: `0x${hex(call.functionParameters)}` as Hex,
      });
      if (outer.functionName !== "multicall") return unknown("It isn't the router's multicall");
      calls = outer.args[0] as readonly Hex[];
    } catch {
      return unknown("Its call to the router doesn't decode");
    }
    if (calls.length !== 2) return unknown("The router call has extra steps");
    const [first, second] = calls.map((data) => {
      try {
        return decodeFunctionData({ abi: saucerRouterAbi, data });
      } catch {
        return null;
      }
    });
    if (first?.functionName !== "exactInputSingle" || !second)
      return unknown("The router call isn't one swap");
    const p = first.args[0] as {
      tokenIn: Hex;
      tokenOut: Hex;
      fee: number;
      recipient: Hex;
      deadline: bigint;
      amountIn: bigint;
      amountOutMinimum: bigint;
    };
    const whbar = entityIdToEvmAddress(config.whbar);
    const usdc = entityIdToEvmAddress(config.usdc);
    const router = entityIdToEvmAddress(config.saucerswap.v2SwapRouter);
    const value = big(call.amount);
    if (p.fee !== config.saucerswap.whbarUsdcFee) return unknown("It swaps in a pool other than ours");
    if (isAddressEqual(p.tokenIn, whbar) && isAddressEqual(p.tokenOut, usdc)) {
      if (second.functionName !== "refundETH") return unknown("The HBAR swap doesn't refund what's left");
      if (!isAddressEqual(p.recipient, treasuryEvm)) return unknown("The USDC goes to someone else");
      if (value !== p.amountIn) return unknown("The HBAR sent and the amount swapped differ");
      return {
        kind: "swap",
        from: "HBAR",
        amountIn: p.amountIn.toString(),
        minOut: p.amountOutMinimum.toString(),
        deadlineS: Number(p.deadline),
      };
    }
    if (isAddressEqual(p.tokenIn, usdc) && isAddressEqual(p.tokenOut, whbar)) {
      if (value !== 0n) return unknown("A USDC swap sends HBAR too");
      if (second.functionName !== "unwrapWHBAR") return unknown("The USDC swap doesn't unwrap to HBAR");
      const [minimum, recipient] = second.args as readonly [bigint, Hex];
      if (!isAddressEqual(p.recipient, router) || !isAddressEqual(recipient, treasuryEvm))
        return unknown("The HBAR goes to someone else");
      return {
        kind: "swap",
        from: "USDC",
        amountIn: p.amountIn.toString(),
        // biome-ignore lint/complexity/useMathMinMax: bigints, which Math.max doesn't take
        minOut: (minimum > p.amountOutMinimum ? minimum : p.amountOutMinimum).toString(),
        deadlineS: Number(p.deadline),
      };
    }
    return unknown("It swaps tokens other than HBAR and USDC");
  }

  if (body.cryptoApproveAllowance) {
    const a = body.cryptoApproveAllowance;
    if (a.cryptoAllowances?.length || a.nftAllowances?.length || (a.tokenAllowances?.length ?? 0) !== 1)
      return unknown("It allows more than one USDC limit");
    const t = a.tokenAllowances?.[0] as proto.ITokenAllowance;
    if (tokenIdOf(t.tokenId) !== config.usdc) return unknown("It allows a token other than USDC");
    const owner = idOf(t.owner);
    if (owner && owner !== treasury) return unknown("It allows another account's USDC");
    const spender = idOf(t.spender);
    if (spender !== config.saucerswap.v2SwapRouter) return unknown("It allows someone other than the router");
    return { kind: "allowance", spender, units: big(t.amount).toString() };
  }

  if (body.cryptoUpdateAccount) {
    const u = body.cryptoUpdateAccount;
    if (idOf(u.accountIDToUpdate) !== treasury) return unknown("It changes another account");
    // A decoded message carries only the fields that were set as its own properties (defaults live on its prototype).
    const changed = Object.keys(u).filter((k) => k !== "accountIDToUpdate" && k !== "key");
    if (changed.length) return unknown(`It changes more than the owners (${changed.join(", ")})`);
    const t = thresholdOf(u.key);
    if (!t) return unknown("Its new key isn't one list of owners");
    return { kind: "owners", keys: t.keys, threshold: t.threshold };
  }

  return unknown("It's a kind of transaction this app doesn't propose");
}
