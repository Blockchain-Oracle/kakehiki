/**
 * What the page reads about an account from the mirror node, in the browser (it allows any origin): who it is, its
 * key type, HBAR, whether it can hold USDC, and what it lets the Kakehiki vault spend. A read that fails throws, so
 * the caller shows `readiness-unknown` and never guesses (D55).
 */
import { type EntityId, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import type { Hex } from "viem";

export type KeyType = "ECDSA_SECP256K1" | "ED25519" | "other";

export interface AccountSnapshot {
  accountId: EntityId;
  evmAddress: Hex | null;
  /** Null for a hollow account: made by a transfer to its EVM address, not yet signed for (`account-not-active`). */
  keyType: KeyType | null;
  tinybars: bigint;
  /** USDC in base units, or null when the account can't hold USDC yet (`usdc-not-allowed`). */
  usdc: bigint | null;
  /** SaucerSwap's wrapped HBAR (8 decimals), or null when the account doesn't hold it. */
  whbar: bigint | null;
  /** Free token slots: -1 unlimited, 0 none (a token must be associated before it can arrive). */
  autoAssociations: number;
}

class MirrorError extends Error {}

async function get<T>(network: Network, path: string): Promise<T | null> {
  const response = await fetch(`${NETWORK_CONFIG[network].mirrorUrl}/api/v1${path}`, {
    headers: { accept: "application/json" },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new MirrorError(`Mirror node ${path}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

interface AccountJson {
  account: EntityId;
  evm_address: string | null;
  key: { _type: string; key: string } | null;
  balance: { balance: number };
  max_automatic_token_associations: number;
}

interface TokensJson {
  tokens: { token_id: string; balance: number }[];
}

/** An account by id (`0.0.x`) or EVM address; null when there is no account there yet. */
export async function readAccount(network: Network, idOrAddress: string): Promise<AccountSnapshot | null> {
  const id = idOrAddress.toLowerCase();
  // One token per query: the mirror's `token.id` filter takes one id, and an account may hold hundreds of tokens. The
  // tokens path takes an EVM address as well as an account ID, so all three reads go out together (one round trip on
  // a slow mirror, not two).
  const balance = async (tokenId: EntityId) => {
    const found = await get<TokensJson>(network, `/accounts/${id}/tokens?token.id=${tokenId}`);
    const row = found?.tokens.find((t) => t.token_id === tokenId);
    return row ? BigInt(row.balance) : null;
  };
  const [account, usdc, whbar] = await Promise.all([
    get<AccountJson>(network, `/accounts/${id}?transactions=false`),
    balance(NETWORK_CONFIG[network].usdc),
    balance(NETWORK_CONFIG[network].whbar),
  ]);
  if (!account) return null;
  const type = account.key?._type;
  return {
    accountId: account.account,
    evmAddress: (account.evm_address?.toLowerCase() as Hex | undefined) ?? null,
    keyType: !type ? null : type === "ECDSA_SECP256K1" || type === "ED25519" ? type : "other",
    tinybars: BigInt(account.balance.balance),
    usdc,
    whbar,
    autoAssociations: account.max_automatic_token_associations,
  };
}

interface RateJson {
  current_rate: { cent_equivalent: number; hbar_equivalent: number };
}

/** HBAR's price in dollars from the network's own exchange rate (the one fees are priced in), refreshed hourly. */
export async function readHbarUsd(network: Network): Promise<number> {
  const rate = await get<RateJson>(network, "/network/exchangerate");
  if (!rate) throw new MirrorError("Mirror node has no exchange rate");
  return rate.current_rate.cent_equivalent / rate.current_rate.hbar_equivalent / 100;
}

interface AllowancesJson {
  allowances: { amount: number; spender: string; token_id: string }[];
}

/** The USDC `owner` still lets `spender` (the vault's contract id) take, in base units; 0 when none. */
export async function readUsdcAllowance(
  network: Network,
  owner: EntityId,
  spender: EntityId,
): Promise<bigint> {
  const usdcId = NETWORK_CONFIG[network].usdc;
  const found = await get<AllowancesJson>(
    network,
    `/accounts/${owner}/allowances/tokens?spender.id=${spender}&token.id=${usdcId}`,
  );
  const row = found?.allowances.find((a) => a.spender === spender && a.token_id === usdcId);
  return BigInt(row?.amount ?? 0);
}

interface TransactionJson {
  transactions: { result: string }[];
}

/** A transaction's result by id (`0.0.x@s.n`), or null while the mirror node hasn't seen it. */
export async function readTransactionResult(network: Network, transactionId: string): Promise<string | null> {
  const [account, start] = transactionId.split("@");
  if (!account || !start) return null;
  const found = await get<TransactionJson>(network, `/transactions/${account}-${start.replace(".", "-")}`);
  return found?.transactions[0]?.result ?? null;
}
