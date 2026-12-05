import {
  buildLedgerDay,
  type CostMap,
  currentDeployment,
  DAY_MS,
  DEPLOYMENTS,
  dayStartMs,
  type EntityId,
  entityIdToEvmAddress,
  hourOf,
  type LedgerDay,
  NETWORK_CONFIG,
  type Network,
  OUR_ACCOUNTS,
} from "@kakehiki/core";
import {
  agentAccountsOwnedBy,
  agentThinking,
  houseFees,
  ledgerCalls,
  ledgerPost,
  testAccountAddresses,
} from "@kakehiki/db";
import { agentTransactions, evmAliasOf, usdPerHbarAt } from "@kakehiki/hedera";
import { db } from "./db";

/** After midnight, how long until the indexer and the mirror node hold the whole day and its numbers stop moving. */
const SETTLE_MS = 10 * 60_000;
/** Today's ledger is read again at most this often. */
const TODAY_TTL_MS = 60_000;
/** Finished days kept in memory. */
const KEEP_DAYS = 120;

export interface HouseLedger {
  ledger: LedgerDay;
  house: EntityId;
  topic: EntityId | null;
  /** The day's record on the House agent's topic (R58), once posted. */
  post: { n: number; sequence: number | null; transactionId: string } | null;
}

const finished = new Map<string, HouseLedger>();
const today = new Map<string, { at: number; value: Promise<HouseLedger> }>();

/**
 * One UTC day of the House's books: the calls whose rounds finished that day with who funded each caller, the fees the
 * vault paid the House agent, what the agent spent by kind and the top-ups it received, its thinking, and the record
 * of the day on its topic. A finished day is read once; today is read again at most once a minute.
 */
export async function houseLedger(
  net: Network,
  day: string,
  nowMs = Date.now(),
): Promise<HouseLedger | null> {
  const ours = OUR_ACCOUNTS[net];
  const deployment = currentDeployment(net);
  if (!ours.house || !deployment) return null;
  const key = `${net}:${deployment.version}:${day}`;
  const done = finished.get(key);
  if (done) {
    // The record may land after the day was cached: look again until it has a place in the topic.
    if (done.topic && done.post?.sequence == null) done.post = await ledgerPost(db(), net, done.topic, day);
    return done;
  }
  const cached = today.get(key);
  if (cached && nowMs - cached.at < TODAY_TTL_MS) return cached.value;
  const value = read(net, day, nowMs, ours.house, ours.houseTopic, ours.all, deployment);
  today.set(key, { at: nowMs, value });
  try {
    const result = await value;
    if (result.ledger.final) {
      if (finished.size >= KEEP_DAYS) finished.delete(finished.keys().next().value as string);
      finished.set(key, result);
      today.delete(key);
    }
    return result;
  } catch (error) {
    today.delete(key);
    throw error;
  }
}

async function read(
  net: Network,
  day: string,
  nowMs: number,
  house: EntityId,
  topic: EntityId | null,
  ourIds: readonly EntityId[],
  deployment: NonNullable<ReturnType<typeof currentDeployment>>,
): Promise<HouseLedger> {
  const fromMs = dayStartMs(day);
  const toMs = Math.min(fromMs + DAY_MS, nowMs);
  const version = deployment.version;
  const [calls, fees, testAddresses, txs, thinking, post, agentsOurs] = await Promise.all([
    ledgerCalls(db(), net, version, fromMs, toMs),
    houseFees(db(), net, version, fromMs, toMs),
    testAccountAddresses(db(), net),
    agentTransactions(net, house, fromMs, toMs),
    agentThinking(db(), net, house, fromMs, toMs, day),
    topic ? ledgerPost(db(), net, topic, day) : Promise.resolve(null),
    agentAccountsOwnedBy(db(), net, ourIds),
  ]);

  // Every address a call from one of our own accounts can come from: its alias and its long-zero form.
  const ourAll = [...ourIds, ...(agentsOurs as EntityId[])];
  const aliases = await Promise.all(ourAll.map((id) => evmAliasOf(net, id).catch(() => null)));
  const oursEvm = new Set<string>(testAddresses);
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

  const ledger = buildLedgerDay({
    day,
    nowMs,
    settleMs: SETTLE_MS,
    house,
    calls,
    ours: oursEvm,
    ourIds: new Set(ourAll),
    fees,
    txs,
    costMap,
    usdPerHbar: (hour) => rates.get(hour) ?? fallback,
    // The House decides by written rules: a decision made with a model has its cost logged by the agents' brain.
    thinking: {
      decisions: thinking.decisions,
      withModel: thinking.withModel,
      usd: 0,
      paymentTx: thinking.paymentTx,
    },
  });
  return { ledger, house, topic, post };
}
