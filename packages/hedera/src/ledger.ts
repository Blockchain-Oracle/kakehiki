import {
  type AgentTx,
  buildLedgerDay,
  type CostMap,
  DAY_MS,
  DEPLOYMENTS,
  dayStartMs,
  type EntityId,
  entityIdToEvmAddress,
  hourOf,
  LEDGER_SETTLE_MS,
  type LedgerCallIn,
  type LedgerDay,
  type LedgerFee,
  NETWORK_CONFIG,
  type Network,
} from "@kakehiki/core";
import { z } from "zod";
import { hbarAt, mirrorGet } from "./mirror";

/**
 * The mirror-node reads behind the House's books (`buildLedgerDay` in `@kakehiki/core`): every transaction on the
 * House agent's account in a window, the network's dollar rate for HBAR at an hour, and an account's EVM alias.
 * Public data only; nothing is signed.
 */

const PAGE = 100;
/** Pages read for one window at most: a day of House activity is about 8. */
const MAX_PAGES = 60;

const transactionsSchema = z.object({
  transactions: z.array(
    z.object({
      transaction_id: z.string(),
      consensus_timestamp: z.string(),
      name: z.string(),
      entity_id: z.string().nullable().optional(),
      result: z.string(),
      charged_tx_fee: z.number(),
      transfers: z.array(z.object({ account: z.string(), amount: z.number() })).default([]),
      token_transfers: z
        .array(z.object({ token_id: z.string(), account: z.string(), amount: z.number() }))
        .default([]),
    }),
  ),
  links: z.object({ next: z.string().nullable() }),
});

/** Accounts below this number are the network's own (nodes, fee and staking accounts), never a counterparty. */
const FIRST_USER_ACCOUNT = 1000;

/** The other side of `account`'s HBAR: whoever gave the most when it gained, or took the most when it paid. */
function counterpartyOf(
  transfers: readonly { account: string; amount: number }[],
  account: EntityId,
  own: bigint,
): EntityId | null {
  const others = transfers.filter(
    (x) => x.account !== account && Number(x.account.split(".")[2]) >= FIRST_USER_ACCOUNT,
  );
  const pick = own > 0n ? others.filter((x) => x.amount < 0) : others.filter((x) => x.amount > 0);
  pick.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  return (pick[0]?.account ?? null) as EntityId | null;
}

/**
 * The part of a transaction's network fee `account` paid. It all falls on the payer; but a relayed EVM transaction
 * names the relay as payer while the signer pays its gas, and the relay pays only what the signer's gas price falls
 * short of. So for a transaction someone else paid, the account's share is what it lost less any value it sent to other
 * user accounts (a swap's HBAR, a payment), never more than the fee itself.
 */
function feeShare(
  transfers: readonly { account: string; amount: number }[],
  account: EntityId,
  payer: string,
  own: bigint,
  charged: bigint,
): bigint {
  if (payer === account) return charged;
  const value = transfers
    .filter(
      (x) =>
        x.account !== account && x.account !== payer && Number(x.account.split(".")[2]) >= FIRST_USER_ACCOUNT,
    )
    .reduce((sum, x) => sum + BigInt(x.amount), 0n);
  const share = -own - value;
  if (share <= 0n) return 0n;
  return share < charged ? share : charged;
}

const tsMs = (consensus: string) => Math.floor(Number(consensus) * 1000);
const tsArg = (ms: number) => `${Math.floor(ms / 1000)}.${String((ms % 1000) * 1_000_000).padStart(9, "0")}`;

/** Every transaction on `account` with a consensus time in [fromMs, toMs), oldest first. */
export async function agentTransactions(
  network: Network,
  account: EntityId,
  fromMs: number,
  toMs: number,
): Promise<AgentTx[]> {
  const out: AgentTx[] = [];
  const usdc = NETWORK_CONFIG[network].usdc;
  let path: string | null =
    `/transactions?account.id=${account}&timestamp=gte:${tsArg(fromMs)}&timestamp=lt:${tsArg(toMs)}&order=asc&limit=${PAGE}`;
  for (let page = 0; path !== null && page < MAX_PAGES; page += 1) {
    const body: z.infer<typeof transactionsSchema> | null = await mirrorGet(
      network,
      path,
      transactionsSchema,
    );
    if (!body) break;
    for (const t of body.transactions) {
      const own = t.transfers
        .filter((x) => x.account === account)
        .reduce((sum, x) => sum + BigInt(x.amount), 0n);
      const payer = t.transaction_id.split("-")[0] as EntityId;
      out.push({
        id: t.transaction_id,
        atMs: tsMs(t.consensus_timestamp),
        name: t.name,
        entityId: (t.entity_id ?? null) as EntityId | null,
        hbar: own,
        fee: feeShare(t.transfers, account, payer, own, BigInt(t.charged_tx_fee)),
        usdc: t.token_transfers
          .filter((x) => x.account === account && x.token_id === usdc)
          .reduce((sum, x) => sum + BigInt(x.amount), 0n),
        counterparty: counterpartyOf(t.transfers, account, own),
        ok: t.result === "SUCCESS",
      });
    }
    path = body.links.next ? body.links.next.replace(/^\/api\/v1/, "") : null;
  }
  return out;
}

const createdSchema = z.object({ created_timestamp: z.string().nullable() });
/** An account's creation never changes: read once per account for the life of the process. */
const createdSeen = new Map<string, number | null>();

/**
 * When an account was created (ms), from the mirror node; null when the mirror doesn't know it (not yet created).
 * Throws when the mirror node fails, so a caller never mistakes an outage for "no account".
 */
export async function accountCreatedMs(network: Network, account: EntityId): Promise<number | null> {
  const key = `${network}:${account}`;
  const seen = createdSeen.get(key);
  if (seen !== undefined) return seen;
  const created = (await mirrorGet(network, `/accounts/${account}`, createdSchema))?.created_timestamp;
  const ms = created ? Math.floor(Number(created) * 1000) : null;
  if (ms !== null) createdSeen.set(key, ms);
  return ms;
}

/**
 * An account's HBAR (tinybars) at exactly `atMs`, before anything at that instant. Throws when the mirror node fails.
 */
export async function hbarExactlyAt(network: Network, account: EntityId, atMs: number): Promise<bigint> {
  return (await exactlyAt(network, account, atMs, null)).hbar;
}

/**
 * An account's HBAR (tinybars) and one token's balance (base units) at exactly `atMs`, before anything at that
 * instant: the mirror node's last balance snapshot (taken every few minutes) plus every transfer on the account after
 * it, fees and a contract's token transfers (child records) included; with no snapshot yet, every transfer it ever had
 * (0 before it existed). A day's books open and close on it, so their rows add up to the change to the unit. Throws
 * when the mirror node fails.
 */
export async function exactlyAt(
  network: Network,
  account: EntityId,
  atMs: number,
  token: EntityId | null,
): Promise<{ hbar: bigint; token: bigint }> {
  const snapshot = await hbarAt(network, account, atMs);
  let after = snapshot ? `gt:${snapshot.consensus}` : null;
  if (!after) {
    // No snapshot yet: count from the account's creation (asking from time 0 walks the mirror's empty windows).
    const createdMs = await accountCreatedMs(network, account);
    if (createdMs === null || createdMs >= atMs) return { hbar: 0n, token: 0n };
    after = `gte:${tsArg(createdMs)}`;
  }
  let total = BigInt(snapshot?.tinybars ?? 0);
  let held = BigInt(snapshot?.tokens.find((t) => t.token_id === token)?.balance ?? 0);
  let path: string | null =
    `/transactions?account.id=${account}&timestamp=${after}&timestamp=lt:${tsArg(atMs)}&order=asc&limit=${PAGE}`;
  for (let page = 0; path !== null; page += 1) {
    if (page === MAX_PAGES) throw new Error(`Mirror node: more than ${MAX_PAGES} pages after the snapshot`);
    const body: z.infer<typeof transactionsSchema> | null = await mirrorGet(
      network,
      path,
      transactionsSchema,
    );
    if (!body) break;
    for (const t of body.transactions) {
      for (const x of t.transfers) if (x.account === account) total += BigInt(x.amount);
      for (const x of t.token_transfers)
        if (x.account === account && x.token_id === token) held += BigInt(x.amount);
    }
    path = body.links.next ? body.links.next.replace(/^\/api\/v1/, "") : null;
  }
  return { hbar: total, token: held };
}

const rateSchema = z.object({
  current_rate: z.object({ cent_equivalent: z.number(), hbar_equivalent: z.number() }),
});

const rates = new Map<string, number>();
const KEEP_RATES = 5_000;

/** Dollars per HBAR by the network's own exchange rate at `ms` (fees are charged at it), cached by hour. */
export async function usdPerHbarAt(network: Network, ms: number): Promise<number> {
  const hour = Math.floor(ms / 3_600_000) * 3_600_000;
  const key = `${network}:${hour}`;
  const hit = rates.get(key);
  if (hit !== undefined) return hit;
  const body = await mirrorGet(
    network,
    `/network/exchangerate?timestamp=${tsArg(hour + 60_000)}`,
    rateSchema,
  );
  if (!body) throw new Error(`No exchange rate at ${new Date(hour).toISOString()}`);
  const usd = body.current_rate.cent_equivalent / body.current_rate.hbar_equivalent / 100;
  if (rates.size >= KEEP_RATES) rates.delete(rates.keys().next().value as string);
  rates.set(key, usd);
  return usd;
}

const aliasSchema = z.object({ evm_address: z.string().nullable().optional() });
const aliases = new Map<string, string | null>();

/** An account's EVM alias (the address an ECDSA wallet calls from), or null when it has none. Cached for good. */
export async function evmAliasOf(network: Network, account: EntityId): Promise<string | null> {
  const key = `${network}:${account}`;
  if (aliases.has(key)) return aliases.get(key) ?? null;
  const body = await mirrorGet(network, `/accounts/${account}?transactions=false`, aliasSchema);
  const alias = body?.evm_address ? body.evm_address.toLowerCase() : null;
  aliases.set(key, alias);
  return alias;
}

/**
 * One UTC day of the House's books from the database's part (its calls, the fees the vault paid, the test accounts,
 * its thinking, the agents we run) and the mirror node's (every transaction on its account, each hour's HBAR rate,
 * our accounts' EVM aliases). The House page and the worker that posts each finished day both build it here.
 */
export async function houseLedgerDay(args: {
  net: Network;
  day: string;
  nowMs: number;
  house: EntityId;
  topic: EntityId | null;
  ourIds: readonly EntityId[];
  calls: readonly LedgerCallIn[];
  fees: readonly LedgerFee[];
  testAddresses: ReadonlySet<string>;
  thinking: { decisions: number; withModel: number; paymentTx: string | null };
  agentsOurs: readonly string[];
  /** Accounts our funder sent test funds to, wallets people brought included. */
  toppedUp?: readonly string[];
}): Promise<LedgerDay> {
  const { net, day, nowMs, house, topic } = args;
  const fromMs = dayStartMs(day);
  const toMs = Math.min(fromMs + DAY_MS, nowMs);
  const txs = await agentTransactions(net, house, fromMs, toMs);

  // Every address a call from one of our own or funded accounts can come from: its alias and its long-zero form.
  const ourAll = [
    ...new Set([
      ...args.ourIds,
      ...(args.agentsOurs as EntityId[]),
      ...((args.toppedUp ?? []) as EntityId[]),
    ]),
  ];
  const aliases = await Promise.all(ourAll.map((id) => evmAliasOf(net, id).catch(() => null)));
  const oursEvm = new Set<string>(args.testAddresses);
  for (const [i, id] of ourAll.entries()) {
    oursEvm.add(entityIdToEvmAddress(id).toLowerCase());
    const alias = aliases[i];
    if (alias) oursEvm.add(alias);
  }

  const hours = [...new Set(txs.map((t) => hourOf(t.atMs)))];
  const rates = new Map<number, number>();
  await Promise.all(hours.map(async (h) => rates.set(h, await usdPerHbarAt(net, h))));
  const fallback = rates.size > 0 ? ([...rates.values()].at(-1) ?? 0) : 0;

  // Costs on any deployment's contracts count: an older version's rounds still settle after a new one goes live.
  const versions = Object.values(DEPLOYMENTS[net].versions);
  const swap = NETWORK_CONFIG[net].saucerswap;
  const costMap: CostMap = {
    topic,
    priceGates: versions.map((v) => v.contracts.PriceGate.id as EntityId),
    roundBooks: versions.map((v) => v.contracts.RoundBook.id as EntityId),
    vaults: versions.map((v) => v.contracts.HouseVault.id as EntityId),
    swaps: [swap.v1Router, swap.v2SwapRouter, swap.whbarHelper],
    tokens: [NETWORK_CONFIG[net].usdc, NETWORK_CONFIG[net].whbar],
  };

  return buildLedgerDay({
    day,
    nowMs,
    settleMs: LEDGER_SETTLE_MS,
    calls: args.calls,
    ours: oursEvm,
    ourIds: new Set(ourAll),
    fees: args.fees,
    txs,
    costMap,
    usdPerHbar: (hour) => rates.get(hour) ?? fallback,
    // The House decides by written rules: a decision made with a model has its cost logged by the agents' brain.
    thinking: { ...args.thinking, usd: 0 },
  });
}
