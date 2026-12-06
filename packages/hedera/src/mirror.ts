import { type EntityId, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import type { Hex } from "viem";
import { z } from "zod";

/**
 * Mirror node REST reads (context/01-hedera-platform/networks-and-endpoints.md). The mirror trails consensus by a
 * few seconds, so a read of something just created goes through `untilMirrored`.
 */
export async function mirrorGet<S extends z.ZodType>(
  network: Network,
  path: string,
  schema: S,
): Promise<z.infer<S> | null> {
  const response = await fetch(`${NETWORK_CONFIG[network].mirrorUrl}/api/v1${path}`, {
    headers: { accept: "application/json" },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Mirror node ${path}: HTTP ${response.status}`);
  return schema.parse(await response.json());
}

const entityId = z.string().regex(/^\d+\.\d+\.\d+$/) as unknown as z.ZodType<EntityId>;

const callErrorSchema = z.object({
  _status: z.object({ messages: z.array(z.object({ data: z.string().optional() })) }),
});

/**
 * The revert data of a call as the mirror node's own EVM runs it, or null if it succeeds there. The relay's
 * `eth_estimateGas` and `eth_call` answer a revert with `CONTRACT_REVERT_EXECUTED` and drop the data; this endpoint
 * keeps it, so the contract's own error can be named.
 */
export async function mirrorRevertData(
  network: Network,
  call: { from: Hex; to: Hex; data: Hex },
): Promise<Hex | null> {
  const response = await fetch(`${NETWORK_CONFIG[network].mirrorUrl}/api/v1/contracts/call`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ ...call, estimate: false, block: "latest" }),
  });
  if (response.ok) return null;
  const parsed = callErrorSchema.safeParse(await response.json().catch(() => null));
  const data = parsed.success ? parsed.data._status.messages[0]?.data : undefined;
  return data && /^0x[0-9a-fA-F]{8,}$/.test(data) ? (data as Hex) : null;
}

/** An EVM transaction's record on the mirror node (`/contracts/results/{hash}`, and each item of the list). */
const contractResultSchema = z.object({
  hash: z.string(),
  result: z.string(),
  error_message: z.string().nullable().optional(),
  /** The sender in long-zero form (`0x000…b31a90` for 0.0.11737744), even for an account with an EVM alias. */
  from: z.string(),
  to: z.string().nullable(),
  amount: z.number().nullable().optional(),
  function_parameters: z.string(),
  nonce: z.number().nullable().optional(),
  timestamp: z.string(),
});
export type ContractResult = z.infer<typeof contractResultSchema>;

/**
 * What a mined transaction reverted with, from the mirror node's record of it (a receipt from the relay carries no
 * revert data): the raw revert data, or the network's status when there is none; null if it succeeded.
 */
export async function minedRevertData(network: Network, hash: Hex): Promise<string | null> {
  const record = await untilMirrored(`transaction ${hash}`, () =>
    mirrorGet(network, `/contracts/results/${hash}`, contractResultSchema),
  );
  return record.result === "SUCCESS" ? null : record.error_message || record.result;
}

const contractSchema = z.object({ contract_id: entityId, evm_address: z.string() });

/** The Hedera id (`0.0.x`) of the contract at an EVM address, or null while the mirror hasn't seen it. */
export async function contractIdOf(network: Network, address: Hex): Promise<EntityId | null> {
  const contract = await mirrorGet(network, `/contracts/${address}`, contractSchema);
  return contract?.contract_id ?? null;
}

const accountSchema = z.object({
  account: entityId,
  evm_address: z.string().nullable(),
  balance: z.object({ balance: z.number() }),
});

/** An account's EVM address and HBAR balance (tinybars), or null while the mirror hasn't seen it. */
export async function accountInfo(
  network: Network,
  account: EntityId,
): Promise<{ evmAddress: Hex | null; tinybars: number } | null> {
  const found = await mirrorGet(network, `/accounts/${account}`, accountSchema);
  if (!found) return null;
  return {
    evmAddress: (found.evm_address?.toLowerCase() as Hex | undefined) ?? null,
    tinybars: found.balance.balance,
  };
}

const walletSchema = z.object({
  balance: z.object({
    balance: z.number(),
    tokens: z.array(z.object({ token_id: z.string(), balance: z.number() })).default([]),
  }),
});

/** An account's HBAR (tinybars) and its token balances (base units) as the mirror node has them now. */
export async function walletBalances(
  network: Network,
  account: EntityId,
): Promise<{ tinybars: number; tokens: Map<string, number> } | null> {
  const found = await mirrorGet(network, `/accounts/${account}`, walletSchema);
  if (!found) return null;
  return {
    tinybars: found.balance.balance,
    tokens: new Map(found.balance.tokens.map((t) => [t.token_id, t.balance])),
  };
}

const balancesSchema = z.object({
  timestamp: z.string().nullable(),
  balances: z.array(
    z.object({
      account: entityId,
      balance: z.number(),
      tokens: z.array(z.object({ token_id: z.string(), balance: z.number() })).default([]),
    }),
  ),
});

/**
 * An account's HBAR (tinybars) as of a moment, from the mirror node's balance snapshots (taken every few minutes): the
 * latest snapshot at or before `atMs` and when it was taken (to the nanosecond in `consensus`), or null when there is
 * none (the account didn't exist).
 */
export async function hbarAt(
  network: Network,
  account: EntityId,
  atMs: number,
): Promise<{
  snapshotMs: number;
  consensus: string;
  tinybars: number;
  /** Each token's balance (base units) in the same snapshot. */
  tokens: { token_id: string; balance: number }[];
} | null> {
  const seconds = Math.floor(atMs / 1000);
  const found = await mirrorGet(
    network,
    `/balances?account.id=${account}&timestamp=lte:${seconds}.000000000`,
    balancesSchema,
  );
  const row = found?.balances[0];
  if (!found?.timestamp || !row) return null;
  return {
    snapshotMs: Math.floor(Number(found.timestamp) * 1000),
    consensus: found.timestamp,
    tinybars: row.balance,
    tokens: row.tokens,
  };
}

const tokenRelationshipsSchema = z.object({
  tokens: z.array(
    z.object({
      token_id: entityId,
      balance: z.number(),
      automatic_association: z.boolean(),
      freeze_status: z.string(),
    }),
  ),
});

export type TokenRelationship = z.infer<typeof tokenRelationshipsSchema>["tokens"][number];

/** An account's or contract's relationship with one token, or null when it is not associated. */
export async function tokenRelationship(
  network: Network,
  account: EntityId,
  token: EntityId,
): Promise<TokenRelationship | null> {
  const page = await mirrorGet(
    network,
    `/accounts/${account}/tokens?token.id=${token}`,
    tokenRelationshipsSchema,
  );
  return page?.tokens.find((t) => t.token_id === token) ?? null;
}

const rateSchema = z.object({ cent_equivalent: z.number().int(), hbar_equivalent: z.number().int() });
const exchangeRateSchema = z.object({ current_rate: rateSchema, next_rate: rateSchema });

/**
 * Tinybars for a fee priced in tinycents, at the network's exchange rate (the rate contracts read on chain, updated
 * hourly). Returns the larger of the current and next rate's answer, so a fee paid at the turn of the hour is still
 * covered; the payer refunds what is left over.
 */
export async function tinycentsToTinybars(network: Network, tinycents: bigint): Promise<bigint> {
  const rates = await mirrorGet(network, "/network/exchangerate", exchangeRateSchema);
  if (!rates) throw new Error(`The ${network} mirror node has no exchange rate`);
  const at = ({ cent_equivalent, hbar_equivalent }: z.infer<typeof rateSchema>) =>
    (tinycents * BigInt(hbar_equivalent) + BigInt(cent_equivalent) - 1n) / BigInt(cent_equivalent);
  const [current, next] = [at(rates.current_rate), at(rates.next_rate)];
  // biome-ignore lint/complexity/useMathMinMax: Math.max throws on bigints
  return current > next ? current : next;
}

/**
 * Dollars per HBAR at the network's own exchange rate: the rate the network charges fees at (the fee schedule is in
 * dollars), not HBAR's market price. A fee in HBAR times this is what the trade really cost in dollars.
 */
export async function networkUsdPerHbar(network: Network): Promise<number> {
  const rates = await mirrorGet(network, "/network/exchangerate", exchangeRateSchema);
  if (!rates) throw new Error(`The ${network} mirror node has no exchange rate`);
  return rates.current_rate.cent_equivalent / rates.current_rate.hbar_equivalent / 100;
}

const transactionsSchema = z.object({
  transactions: z.array(z.object({ consensus_timestamp: z.string(), result: z.string(), name: z.string() })),
});
const topicMessageSchema = z.object({ topic_id: entityId, sequence_number: z.number().int() });

/**
 * Where a topic message sent under `transactionId` landed: its sequence number, `"failed"` when the network took
 * the transaction but refused it, or null when the mirror node has no such transaction (it never reached consensus).
 */
export async function topicMessageByTransaction(
  network: Network,
  topicId: EntityId,
  transactionId: string,
): Promise<number | "failed" | null> {
  const [account, validStart] = transactionId.split("@");
  if (!account || !validStart) throw new Error(`Not a transaction id: ${transactionId}`);
  const found = await mirrorGet(
    network,
    `/transactions/${account}-${validStart.replace(".", "-")}`,
    transactionsSchema,
  );
  const tx = found?.transactions.find((t) => t.name === "CONSENSUSSUBMITMESSAGE");
  if (!tx) return null;
  if (tx.result !== "SUCCESS") return "failed";
  const message = await mirrorGet(network, `/topics/messages/${tx.consensus_timestamp}`, topicMessageSchema);
  if (!message || message.topic_id !== topicId) return "failed";
  return message.sequence_number;
}

const transactionResultSchema = z.object({
  transactions: z.array(
    z.object({ result: z.string(), name: z.string(), entity_id: entityId.nullable().optional() }),
  ),
});

/**
 * What became of the transaction sent under `transactionId` (the parent, not its child records): its result
 * (`SUCCESS` or the network's refusal), or null when the mirror node has no such transaction.
 */
export async function transactionResult(network: Network, transactionId: string): Promise<string | null> {
  const [account, validStart] = transactionId.split("@");
  if (!account || !validStart) throw new Error(`Not a transaction id: ${transactionId}`);
  const found = await mirrorGet(
    network,
    `/transactions/${account}-${validStart.replace(".", "-")}`,
    transactionResultSchema,
  );
  return found?.transactions[0]?.result ?? null;
}

const blocksSchema = z.object({ blocks: z.array(z.object({ timestamp: z.object({ to: z.string() }) })) });

/** The newest consensus time the mirror node has (Unix seconds): how far it has caught up. */
export async function mirrorLatest(network: Network): Promise<number | null> {
  const found = await mirrorGet(network, "/blocks?limit=1&order=desc", blocksSchema);
  const to = found?.blocks[0]?.timestamp.to;
  return to ? Number(to) : null;
}

/** The EVM transaction with this hash (every Ethereum transaction, a plain HBAR send too, leaves one), or null. */
export async function contractResult(network: Network, hash: Hex): Promise<ContractResult | null> {
  return mirrorGet(network, `/contracts/results/${hash}`, contractResultSchema);
}

/** The EVM transactions an address sent since `sinceSeconds`, oldest first. */
export async function contractResultsFrom(
  network: Network,
  from: Hex,
  sinceSeconds: number,
): Promise<ContractResult[]> {
  const found = await mirrorGet(
    network,
    `/contracts/results?from=${from.toLowerCase()}&timestamp=gte:${sinceSeconds.toFixed(9)}&order=asc&limit=100`,
    z.object({ results: z.array(contractResultSchema) }),
  );
  return found?.results ?? [];
}

/** `Deposited(address indexed from, uint256 amount)` on HouseVault: the owner's seed and later top-ups of capital. */
const DEPOSITED_TOPIC = "0x2da466a7b24304f47e87fa2e1e5a81b9831ce54fec19055ce277ca2f39ba42c4";

const logsSchema = z.object({
  logs: z.array(
    z.object({
      data: z.string(),
      timestamp: z.string(),
      transaction_hash: z.string(),
      topics: z.array(z.string()).default([]),
    }),
  ),
});

/** A deposit into the vault: USDC (6 decimals), when, its transaction, and who sent it (its EVM address). */
export interface VaultDepositLog {
  amount: bigint;
  consensus: string;
  txHash: string;
  from: Hex | null;
}

/** The mirror searches logs by topic only within a window shorter than 7 days. */
const LOG_WINDOW_S = 7 * 86_400 - 1;

/**
 * Every deposit into the House's vault since it was deployed, oldest first: how much USDC (6 decimals) and its
 * consensus time, so the page can link the seed to its transaction. Read a week at a time, as the mirror requires.
 */
export async function vaultDeposits(
  network: Network,
  vault: EntityId,
  fromMs: number,
  toMs: number,
): Promise<VaultDepositLog[]> {
  const deposits: VaultDepositLog[] = [];
  for (let from = Math.floor(fromMs / 1000); from <= toMs / 1000; from += LOG_WINDOW_S + 1) {
    const found = await mirrorGet(
      network,
      `/contracts/${vault}/results/logs?topic0=${DEPOSITED_TOPIC}&timestamp=gte:${from}&timestamp=lte:${from + LOG_WINDOW_S}&order=asc&limit=25`,
      logsSchema,
    );
    for (const log of found?.logs ?? []) {
      // `Deposited(address indexed from, uint256 amount)`: the sender is the second topic, left-padded to 32 bytes.
      const topic = log.topics[1];
      deposits.push({
        amount: BigInt(log.data),
        consensus: log.timestamp,
        txHash: log.transaction_hash,
        from: topic ? (`0x${topic.slice(-40)}` as Hex) : null,
      });
    }
  }
  return deposits;
}

const aliasAccountSchema = z.object({ account: entityId });

/** The account that holds an EVM address as its alias, or null while there is none. */
export async function accountByEvmAddress(network: Network, address: Hex): Promise<EntityId | null> {
  const found = await mirrorGet(network, `/accounts/${address.toLowerCase()}`, aliasAccountSchema);
  return found?.account ?? null;
}

/** Repeats `read` until it returns a value; fails after `timeoutMs`. */
export async function untilMirrored<T>(
  what: string,
  read: () => Promise<T | null>,
  timeoutMs = 60_000,
  everyMs = 2_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > deadline)
      throw new Error(`The mirror node still doesn't show ${what} after ${timeoutMs / 1000} s`);
    await new Promise((resolve) => setTimeout(resolve, everyMs));
  }
}

const accountKeySchema = z.object({
  key: z.object({ _type: z.string(), key: z.string() }).nullable(),
  memo: z.string().optional(),
});

/**
 * An account's own public key as the mirror shows it (`ED25519` or `ECDSA_SECP256K1`, hex), or null when it is a key
 * list, hollow, or not yet seen: an agent's account takes its owner's key into its 1-of-2 threshold only when known.
 */
export async function accountKey(
  network: Network,
  account: EntityId,
): Promise<{ type: "ED25519" | "ECDSA_SECP256K1"; key: string } | null> {
  const found = await mirrorGet(network, `/accounts/${account}`, accountKeySchema);
  const key = found?.key;
  if (!key || (key._type !== "ED25519" && key._type !== "ECDSA_SECP256K1")) return null;
  return { type: key._type, key: key.key };
}

const allowancesSchema = z.object({
  allowances: z.array(z.object({ amount: z.number(), spender: z.string(), token_id: z.string() })),
});

/** What `owner` has allowed `spender` to move of `token` (base units), per Hedera (HIP-336). */
export async function tokenAllowance(
  network: Network,
  owner: EntityId,
  spender: EntityId,
  token: EntityId,
): Promise<number> {
  const found = await mirrorGet(
    network,
    `/accounts/${owner}/allowances/tokens?spender.id=${spender}&token.id=${token}`,
    allowancesSchema,
  );
  return found?.allowances.find((a) => a.spender === spender && a.token_id === token)?.amount ?? 0;
}

const transactionEntitySchema = z.object({
  transactions: z.array(
    z.object({ entity_id: z.string().nullable(), result: z.string(), consensus_timestamp: z.string() }),
  ),
});

/**
 * The entity a transaction created (an account, a topic) and when it reached consensus, once the mirror shows it;
 * null while it doesn't.
 */
export async function createdEntity(
  network: Network,
  transactionId: string,
): Promise<{ entity: EntityId | null; result: string; atS: number } | null> {
  const [account, rest] = transactionId.split("@");
  const [secs, nanos] = (rest ?? "").split(".");
  const found = await mirrorGet(
    network,
    `/transactions/${account}-${secs}-${nanos}`,
    transactionEntitySchema,
  );
  const tx = found?.transactions[0];
  if (!tx) return null;
  return {
    entity: (tx.entity_id as EntityId | null) ?? null,
    result: tx.result,
    atS: Number(tx.consensus_timestamp),
  };
}
