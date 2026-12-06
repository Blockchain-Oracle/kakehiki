import {
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  HbarUnit,
  type TransactionRecord,
} from "@hiero-ledger/sdk";
import {
  type DcaPlanView,
  type DcaVerdict,
  decideDca,
  decideOrders,
  type HbarStats,
  hbarStats,
  type JobFacts,
  type OpenOrder,
  type OrderInputs,
  type OrderIntent,
  type OrdersVerdict,
  planOrders,
  sizeBuy,
  type Usage,
} from "@kakehiki/agents";
import {
  AGENT_FLOAT,
  AGENT_RULES,
  type Autonomy,
  canonicalJson,
  DCA_RULES,
  dcaSchedulerAbi,
  type EntityId,
  JOBS,
  type JobsDeployment,
  NETWORK_CONFIG,
  type Network,
  ORDER_MANAGER,
  orderVaultAbi,
  type Persona,
  SMART_DCA,
  sha256,
  THINKING_CAP_USD,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { accountInfo, publicClient, tokenAllowance, tokenRelationship } from "@kakehiki/hedera";
import { and, desc, eq, gte } from "drizzle-orm";
import {
  type Abi,
  bytesToHex,
  decodeEventLog,
  encodeFunctionData,
  type Hex,
  hexToBytes,
  stringToHex,
} from "viem";
import type { Decided, DecisionLog } from "./decisions";
import { agentClient } from "./identity";

type AgentRow = typeof schema.agents.$inferSelect;

/** What the runner lends a job: its agent's key and log, and its own bookkeeping. */
export interface JobLive {
  row: AgentRow;
  key: import("@hiero-ledger/sdk").PrivateKey;
  log: DecisionLog;
}

export interface JobKit {
  db: Db;
  network: Network;
  patch(id: string, patch: Record<string, unknown>): Promise<void>;
  finishDecision(
    agentId: string,
    decisionId: string,
    usages: { purpose: string; usage: Usage }[],
    chance: number | null,
    roundKey: string | null,
  ): Promise<void>;
  saw(agentId: string, decisionId: string, text: string): Promise<void>;
  memory(agentId: string): Promise<{ knows: string[]; saw: string[]; learned: string[] }>;
  thinkingToday(agentId: string): Promise<{ mine: number; all: number }>;
  ask(input: {
    row: AgentRow;
    decisionId: string;
    action: Record<string, unknown>;
    summary: string;
    expiresMs: number;
  }): Promise<void>;
}

export interface DcaInputs {
  baseUsd: number;
  minMul: number;
  maxMul: number;
  period: string;
  atUtcHour: number;
  floorUsd: number;
}

export interface OrdersInputs extends OrderInputs {
  hbarForSells: number;
  venue: "order_vault" | "saucerswap";
}

interface JobSettings {
  inputs?: { persona?: Persona; instructions?: string };
  dca?: DcaInputs;
  orders?: OrdersInputs;
  dcaPlanId?: number;
  dcaPlan?: Record<string, unknown>;
  dcaDecidedDue?: number;
  dcaBlockedDue?: number;
  dcaStoppedLogged?: boolean;
  ordersOpen?: Record<string, unknown>[];
  ordersSetFrom?: Record<string, number>;
  ordersQuietUntil?: number;
  ordersBlocked?: Record<string, number>;
  lastCheckMs?: number;
  checkNowAt?: number;
}

const USDC = 1e6;
const TINYBARS = 1e8;
const E8 = 1e8;
const GAS_MARGIN = 125n;
/** A call the relay says reverts is still sent with this, so the contract's refusal is on Hedera and in the record. */
const REFUSED_GAS = 250_000;
/** Ask deadlines leave the Hedera backstop this long to see the buy happened. */
const ASK_MARGIN_S = 60;

const usd2 = (x: number) => `$${x.toFixed(2)}`;
const px5 = (x: number) => `$${x.toFixed(5)}`;

export function jobsOf(network: Network): JobsDeployment | null {
  return JOBS[network];
}

/** Both prices as the contracts read them: Chainlink's and the pool's, and the gap. */
export async function contractPrices(network: Network, jobs: JobsDeployment) {
  const [pool, oracle, gap] = await publicClient(network).readContract({
    address: jobs.DcaScheduler.address,
    abi: dcaSchedulerAbi,
    functionName: "prices",
  });
  return { poolPrice: Number(pool) / E8, oraclePrice: Number(oracle) / E8, gapBps: Number(gap) };
}

/** Sends a contract call from the agent's own account; the contract's refusal, if any, lands on Hedera too. */
async function sendAs(
  kit: JobKit,
  live: JobLive,
  decided: Decided,
  contract: { id: EntityId; address: Hex },
  abi: Abi,
  data: Hex,
  valueTinybars = 0n,
): Promise<{
  ok: boolean;
  hash: Hex;
  fee: string;
  logs: { eventName: string; args: Record<string, unknown> }[];
  error: string | null;
}> {
  const row = live.row;
  let gas = REFUSED_GAS;
  try {
    gas = Number(
      ((await publicClient(kit.network).estimateGas({
        account: row.evmAddress as Hex,
        to: contract.address,
        data,
        value: valueTinybars * 10n ** 10n,
      })) *
        GAS_MARGIN) /
        100n,
    );
  } catch {
    // The relay says it reverts: sent anyway with a small limit, so the refusal is on chain.
  }
  const client = agentClient(kit.network, row.accountId as EntityId, live.key);
  try {
    let tx = new ContractExecuteTransaction()
      .setContractId(ContractId.fromString(contract.id))
      .setGas(gas)
      .setFunctionParameters(hexToBytes(data));
    if (valueTinybars > 0n) tx = tx.setPayableAmount(Hbar.from(Number(valueTinybars), HbarUnit.Tinybar));
    const frozen = tx.freezeWith(client);
    await frozen.sign(live.key);
    const hash = bytesToHex((await frozen.getTransactionHash()).slice(0, 32));
    await live.log.sent(decided, hash);
    let record: TransactionRecord;
    try {
      const response = await frozen.execute(client);
      record = await response.getRecordQuery().setValidateReceiptStatus(false).execute(client);
    } catch (error) {
      live.log.interrupted(decided);
      throw error;
    }
    const result = record.contractFunctionResult;
    const status = record.receipt.status.toString();
    const fee = (Number(record.transactionFee.toTinybars().toString()) / TINYBARS).toFixed(6);
    const logs: { eventName: string; args: Record<string, unknown> }[] = [];
    for (const log of result?.logs ?? []) {
      try {
        const [first, ...rest] = log.topics.map((t) => bytesToHex(t));
        if (!first) continue;
        const decoded = decodeEventLog({
          abi,
          data: bytesToHex(log.data),
          topics: [first, ...rest],
        }) as unknown as {
          eventName: string;
          args: Record<string, unknown>;
        };
        logs.push(decoded);
      } catch {
        // another contract's log (USDC's, the router's)
      }
    }
    return {
      ok: status === "SUCCESS",
      hash,
      fee,
      logs,
      error: status === "SUCCESS" ? null : (result?.errorMessage?.slice(0, 120) ?? status),
    };
  } finally {
    client.close();
  }
}

async function hbarHeadlines(db: Db, nowMs: number): Promise<JobFacts["headlines"]> {
  const rows = await db
    .select()
    .from(schema.newsItems)
    .where(gte(schema.newsItems.publishedAt, new Date(nowMs - 6 * 3_600_000)))
    .orderBy(desc(schema.newsItems.publishedAt))
    .limit(200);
  return rows
    .filter((n) => (n.assets as string[]).includes("HBAR"))
    .slice(0, 8)
    .map((n) => ({ id: n.id, source: n.source, publishedMs: n.publishedAt.getTime(), title: n.title }));
}

async function facts(
  kit: JobKit,
  row: AgentRow,
  prices: Awaited<ReturnType<typeof contractPrices>>,
  stats: HbarStats,
  nowMs: number,
): Promise<JobFacts> {
  const s = row.settings as JobSettings;
  const [headlines, memory] = await Promise.all([hbarHeadlines(kit.db, nowMs), kit.memory(row.id)]);
  return {
    name: row.name,
    persona: s.inputs?.persona ?? null,
    instructions: s.inputs?.instructions ?? "",
    oraclePrice: prices.oraclePrice,
    poolPrice: prices.poolPrice,
    gapBps: prices.gapBps,
    stats,
    headlines,
    knows: memory.knows,
    learned: memory.learned,
    saw: memory.saw,
    nowMs,
  };
}

async function floatOk(network: Network, row: AgentRow): Promise<{ ok: boolean; hbar: number }> {
  const info = await accountInfo(network, row.accountId as EntityId).catch(() => null);
  const hbar = (info?.tinybars ?? 0) / TINYBARS;
  return { ok: hbar >= AGENT_FLOAT.minToActHbar, hbar };
}

async function overBudget(kit: JobKit, agentId: string): Promise<boolean> {
  const t = await kit.thinkingToday(agentId);
  return t.mine >= THINKING_CAP_USD.perAgentPerDay || t.all >= THINKING_CAP_USD.allAgentsPerDay;
}

// ── Smart DCA ─────────────────────────────────────────────────────────────────────────────────────────────────

type ChainPlan = {
  owner: Hex;
  base: bigint;
  period: number;
  active: boolean;
  agent: Hex;
  nextDue: bigint;
  minMulBps: number;
  maxMulBps: number;
  nextSchedule: Hex;
  budgetLeft: bigint;
  buys: number;
  spent: bigint;
  backstopGas: bigint;
  gasDeposit: bigint;
};

/** The newest plan on the scheduler with this agent and owner; plans are few, so it reads back from the last. */
export async function findDcaPlan(network: Network, agent: Hex, owner: Hex): Promise<number | null> {
  const jobs = jobsOf(network);
  if (!jobs) return null;
  const client = publicClient(network);
  const count = Number(
    await client.readContract({
      address: jobs.DcaScheduler.address,
      abi: dcaSchedulerAbi,
      functionName: "planCount",
    }),
  );
  for (let id = count; id >= 1 && id > count - 200; id--) {
    const p = (await client.readContract({
      address: jobs.DcaScheduler.address,
      abi: dcaSchedulerAbi,
      functionName: "plans",
      args: [BigInt(id)],
    })) as unknown as ChainPlan;
    if (p.agent.toLowerCase() === agent.toLowerCase() && p.owner.toLowerCase() === owner.toLowerCase())
      return id;
  }
  return null;
}

export async function readDcaPlan(network: Network, planId: number): Promise<ChainPlan> {
  const jobs = jobsOf(network) as JobsDeployment;
  return (await publicClient(network).readContract({
    address: jobs.DcaScheduler.address,
    abi: dcaSchedulerAbi,
    functionName: "plans",
    args: [BigInt(planId)],
  })) as unknown as ChainPlan;
}

function planSnapshot(planId: number, p: ChainPlan) {
  return {
    planId,
    active: p.active,
    baseUsd: Number(p.base) / USDC,
    minMul: p.minMulBps / 10_000,
    maxMul: p.maxMulBps / 10_000,
    periodS: Number(p.period),
    nextDueS: Number(p.nextDue),
    budgetLeftUsd: Number(p.budgetLeft) / USDC,
    spentUsd: Number(p.spent) / USDC,
    buys: Number(p.buys),
    gasDepositHbar: Number(p.gasDeposit) / TINYBARS,
    backstop: p.nextSchedule,
  };
}

/** One wake of a Smart DCA agent: quiet until its buy is due, then one decision for the period, then the buy or skip. */
export async function runDca(kit: JobKit, live: JobLive, ownerAsked: boolean): Promise<void> {
  const row = live.row;
  const s = row.settings as JobSettings;
  const jobs = jobsOf(kit.network);
  const nowMs = Date.now();
  if (!jobs || !s.dca) return kit.patch(row.id, { lastCheckMs: nowMs });
  const planId = s.dcaPlanId ?? (await findDcaPlan(kit.network, row.evmAddress as Hex, row.ownerEvm as Hex));
  if (!planId) return kit.patch(row.id, { lastCheckMs: nowMs });
  const plan = await readDcaPlan(kit.network, planId);
  const snapshot = planSnapshot(planId, plan);
  await kit.patch(row.id, { dcaPlanId: planId, dcaPlan: snapshot, lastCheckMs: nowMs });

  if (!plan.active) {
    if (s.dcaStoppedLogged) return;
    const decided = await live.log.decide({
      outcome: "hold",
      action: "hold",
      market: "HBAR/USDC",
      size: null,
      px: null,
      why: `Plan ${planId} has stopped on Hedera (${snapshot.budgetLeftUsd < snapshot.baseUsd * snapshot.minMul ? "budget used" : "stopped or allowance revoked"}): no more buys`,
      checks: [{ name: "plan on chain", limit: "active", value: "stopped", pass: false }],
      feeds: [],
      inputs: { plan: snapshot, condition: "dca-plan-stopped" },
      model: null,
    });
    await kit.saw(row.id, decided.id, `Plan ${planId} stopped on Hedera`);
    await kit.db.update(schema.agents).set({ state: "stopped" }).where(eq(schema.agents.id, row.id));
    await kit.patch(row.id, { dcaStoppedLogged: true, stoppedWhy: "dca-plan-stopped" });
    return;
  }

  const due = Number(plan.nextDue);
  const nowS = Math.floor(nowMs / 1000);
  if (nowS + DCA_RULES.earlyS < due) return;
  if (s.dcaDecidedDue === due && !ownerAsked) return;
  // Past the grace the backstop has bought (or will within seconds): nothing left for the agent this period.
  if (nowS > due + DCA_RULES.graceS - 30) return;

  const [prices, stats, float] = await Promise.all([
    contractPrices(kit.network, jobs),
    hbarStats(SMART_DCA.averageDays, nowMs),
    floatOk(kit.network, row),
  ]);
  const planView: DcaPlanView = {
    baseUsd: snapshot.baseUsd,
    minMul: snapshot.minMul,
    maxMul: snapshot.maxMul,
    budgetLeftUsd: snapshot.budgetLeftUsd,
    floorUsd: s.dca.floorUsd,
  };
  const proposal = sizeBuy(planView, stats, prices.oraclePrice);
  const feeds = [
    { src: "chainlink:HBAR/USD", price: prices.oraclePrice.toFixed(8), ms: nowMs },
    { src: `pool:${jobs.pool}`, price: prices.poolPrice.toFixed(8), ms: nowMs },
  ];
  const f = await facts(kit, row, prices, stats, nowMs);
  const memHash = await sha256(canonicalJson({ knows: f.knows, saw: f.saw, learned: f.learned }));
  const newsHash = await sha256(canonicalJson(f.headlines));

  const usages: { purpose: string; usage: Usage }[] = [];
  let verdict: DcaVerdict = {
    action: proposal.action,
    multiple: proposal.mul,
    why: proposal.why,
    headlines: [],
  };
  let thought = false;
  if (!(await overBudget(kit, row.id))) {
    const made = await decideDca(f, planView, proposal);
    usages.push({ purpose: "decide", usage: made.usage });
    verdict = made.verdict;
    thought = true;
  }

  // The gate: the owner's bounds, floor and budget; the pool against the oracle; the agent's own HBAR for fees.
  const mul = Math.min(planView.maxMul, Math.max(planView.minMul, verdict.multiple));
  const usd = Math.min(planView.baseUsd * mul, planView.budgetLeftUsd);
  const units = BigInt(Math.floor(usd * USDC));
  const [allowance, rel] = await Promise.all([
    tokenAllowance(
      kit.network,
      row.ownerAccount as EntityId,
      jobs.DcaScheduler.id,
      NETWORK_CONFIG[kit.network].usdc,
    ).catch(() => 0),
    tokenRelationship(kit.network, row.ownerAccount as EntityId, NETWORK_CONFIG[kit.network].usdc).catch(
      () => null,
    ),
  ]);
  const checks = [
    ...proposal.checks.slice(0, 3),
    {
      name: "pool vs Chainlink",
      limit: `≤ ${jobs.maxGapBps / 100}%`,
      value: `${(prices.gapBps / 100).toFixed(2)}%`,
      pass: prices.gapBps <= jobs.maxGapBps,
    },
    {
      name: "your USDC and allowance",
      limit: usd2(usd),
      value: `${usd2((rel?.balance ?? 0) / USDC)} · ${usd2(allowance / USDC)}`,
      pass: Math.min(rel?.balance ?? 0, allowance) >= Number(units),
    },
  ];
  let outcome: "act" | "hold" | "asked" | "blocked" = "act";
  let condition: string | null = null;
  let action: "dca_buy" | "dca_skip" = verdict.action === "buy" ? "dca_buy" : "dca_skip";
  let why = thought ? verdict.why : `${proposal.why} (thinking budget used today: the rule decided)`;
  if (action === "dca_buy" && (usd < s.dca.floorUsd || units === 0n)) {
    action = "dca_skip";
    condition = "dca-under-floor";
    why = `Skipped · ${usd2(usd)} is under your ${usd2(s.dca.floorUsd)} floor`;
  }
  const autonomy = row.autonomy as Autonomy;
  if (!float.ok) {
    outcome = "blocked";
    condition = "agent-out-of-hbar";
    why = `Out of HBAR for fees (${float.hbar.toFixed(2)} HBAR): the Hedera schedule buys the base size instead`;
  } else if (action === "dca_buy" && prices.gapBps > jobs.maxGapBps) {
    outcome = "blocked";
    condition = "pool-oracle-gap";
    why = `Held for safety · the pool is ${(prices.gapBps / 100).toFixed(2)}% off Chainlink's price; tries again until ${new Date((due + DCA_RULES.graceS) * 1000).toISOString().slice(11, 16)} UTC`;
  } else if (action === "dca_buy" && !checks[4]?.pass) {
    outcome = "blocked";
    condition = "dca-allowance-short";
    why = `Your USDC or its allowance to the scheduler is under ${usd2(usd)}: add USDC or raise the allowance`;
  } else if (autonomy === "watch") {
    outcome = "hold";
    condition = "agent-watch-only";
    why = `Watch only · would ${action === "dca_buy" ? `buy ${usd2(usd)} (${mul.toFixed(2)}×)` : "skip"}; the Hedera schedule buys the base ${usd2(planView.baseUsd)} at ${new Date((due + DCA_RULES.graceS) * 1000).toISOString().slice(11, 16)} UTC`;
  } else if (autonomy === "ask") {
    outcome = "asked";
  }
  if (outcome === "blocked" && s.dcaBlockedDue === due && condition === "pool-oracle-gap") return;

  const decided = await live.log.decide({
    outcome,
    action,
    market: "HBAR/USDC",
    size: action === "dca_buy" ? usd.toFixed(2) : null,
    px: prices.oraclePrice.toFixed(6),
    why,
    checks,
    feeds,
    inputs: { plan: snapshot, stats, proposal, verdict, condition, prices },
    model: thought ? (usages[0]?.usage.model ?? null) : null,
    effort: thought ? (usages[0]?.usage.effort ?? null) : null,
    mem: memHash,
    news: newsHash,
    chance: null,
  });
  await kit.finishDecision(row.id, decided.id, usages, null, `dca:${planId}:${due}`);
  await kit.saw(
    row.id,
    decided.id,
    `${outcome === "act" ? (action === "dca_buy" ? "Bought" : "Skipped") : outcome === "asked" ? "Asked to buy" : outcome === "blocked" ? "Blocked" : "Watched"} ${action === "dca_buy" ? `${usd2(usd)} (${mul.toFixed(2)}×)` : ""}: ${why}`.slice(
      0,
      220,
    ),
  );
  if (outcome === "blocked") {
    await kit.patch(row.id, { dcaBlockedDue: due });
    return;
  }
  await kit.patch(row.id, { dcaDecidedDue: due });
  if (outcome === "asked") {
    await kit.ask({
      row,
      decisionId: decided.id,
      action: { kind: action, planId, units: units.toString(), mul, reason: condition ?? "agent-skip", due },
      summary:
        action === "dca_buy"
          ? `buy ${usd2(usd)} of HBAR (${mul.toFixed(2)}× base)`
          : "skip this period's buy",
      expiresMs: (due + DCA_RULES.graceS - ASK_MARGIN_S) * 1000,
    });
    return;
  }
  if (outcome === "act")
    await executeDca(kit, live, decided, {
      kind: action,
      planId,
      units,
      mul,
      reason: condition ?? "agent-skip",
    });
}

/** The buy or skip on DcaScheduler, from the agent's account, then its execution record. */
export async function executeDca(
  kit: JobKit,
  live: JobLive,
  decided: Decided,
  a: { kind: "dca_buy" | "dca_skip"; planId: number; units: bigint; mul: number; reason: string },
): Promise<void> {
  const jobs = jobsOf(kit.network) as JobsDeployment;
  const data =
    a.kind === "dca_buy"
      ? encodeFunctionData({
          abi: dcaSchedulerAbi,
          functionName: "buy",
          args: [BigInt(a.planId), a.units, 0n, BigInt(decided.sequence)],
        })
      : encodeFunctionData({
          abi: dcaSchedulerAbi,
          functionName: "skip",
          args: [
            BigInt(a.planId),
            stringToHex(a.reason.slice(0, 31), { size: 32 }),
            BigInt(decided.sequence),
          ],
        });
  const sent = await sendAs(kit, live, decided, jobs.DcaScheduler, dcaSchedulerAbi as Abi, data);
  const bought = sent.logs.find((l) => l.eventName === "Bought");
  const fill = bought
    ? `Bought ${(Number(bought.args.tinybarsOut) / TINYBARS).toFixed(2)} HBAR for ${usd2(Number(bought.args.usdcIn) / USDC)} · ${a.mul.toFixed(2)}× base`
    : sent.ok
      ? "Skipped this period on Hedera"
      : `refused: ${sent.error}`;
  await live.log.executed(decided, {
    status: sent.ok ? "done" : "refused",
    tx: sent.hash,
    fee: sent.fee,
    fill,
  });
  await kit.patch(live.row.id, { dcaPlan: planSnapshot(a.planId, await readDcaPlan(kit.network, a.planId)) });
}

// ── Order manager ─────────────────────────────────────────────────────────────────────────────────────────────

type ChainOrder = {
  owner: Hex;
  buyHbar: boolean;
  status: number;
  limitE8: bigint;
  placedBy: Hex;
  placedAt: bigint;
  expiresAt: bigint;
  amountIn: bigint;
  filledIn: bigint;
  gotOut: bigint;
};

export async function readOrder(network: Network, id: number): Promise<ChainOrder> {
  const jobs = jobsOf(network) as JobsDeployment;
  return (await publicClient(network).readContract({
    address: jobs.OrderVault.address,
    abi: orderVaultAbi,
    functionName: "orders",
    args: [BigInt(id)],
  })) as unknown as ChainOrder;
}

export async function openOrderIds(network: Network): Promise<number[]> {
  const jobs = jobsOf(network) as JobsDeployment;
  const ids = await publicClient(network).readContract({
    address: jobs.OrderVault.address,
    abi: orderVaultAbi,
    functionName: "openOrders",
  });
  return ids.map(Number);
}

export function orderView(id: number, o: ChainOrder) {
  const side = o.buyHbar ? "buy" : "sell";
  return {
    id,
    side,
    limit: Number(o.limitE8) / E8,
    amountIn: o.buyHbar ? Number(o.amountIn) / USDC : Number(o.amountIn) / TINYBARS,
    filledIn: o.buyHbar ? Number(o.filledIn) / USDC : Number(o.filledIn) / TINYBARS,
    gotOut: o.buyHbar ? Number(o.gotOut) / TINYBARS : Number(o.gotOut) / USDC,
    status: (["none", "open", "filled", "cancelled"] as const)[o.status] ?? "none",
    placedBy: o.placedBy,
    placedAtMs: Number(o.placedAt) * 1000,
    venue: "order_vault" as const,
  };
}

/** One wake of an Order manager: place what's missing, move what drifted, cancel what's off; one record each. */
export async function runOrders(kit: JobKit, live: JobLive, ownerAsked: boolean): Promise<void> {
  const row = live.row;
  const s = row.settings as JobSettings;
  const jobs = jobsOf(kit.network);
  const nowMs = Date.now();
  if (!jobs || !s.orders) return kit.patch(row.id, { lastCheckMs: nowMs });
  const client = publicClient(kit.network);
  const owner = row.ownerEvm as Hex;
  const agent = row.evmAddress as Hex;
  const [grant, credit] = await Promise.all([
    client.readContract({
      address: jobs.OrderVault.address,
      abi: orderVaultAbi,
      functionName: "grants",
      args: [owner, agent],
    }),
    client.readContract({
      address: jobs.OrderVault.address,
      abi: orderVaultAbi,
      functionName: "hbarCredit",
      args: [owner],
    }),
  ]);
  const perOrderUsd = Number(grant[0]) / USDC;
  if (perOrderUsd === 0) return kit.patch(row.id, { lastCheckMs: nowMs, ordersOpen: [] });

  const ids = await openOrderIds(kit.network);
  const mine: (ReturnType<typeof orderView> & { raw: ChainOrder })[] = [];
  for (const id of ids) {
    const o = await readOrder(kit.network, id);
    if (o.owner.toLowerCase() === owner.toLowerCase() && o.placedBy.toLowerCase() === agent.toLowerCase())
      mine.push({ ...orderView(id, o), raw: o });
  }
  const setFrom = { ...(s.ordersSetFrom ?? {}) };
  const prices = await contractPrices(kit.network, jobs);
  await kit.patch(row.id, {
    lastCheckMs: nowMs,
    ordersOpen: mine.map(({ raw: _r, ...v }) => v),
    ordersCredit: Number(credit) / TINYBARS,
    ordersGrant: perOrderUsd,
    ordersGapBps: prices.gapBps,
  });
  if (!ownerAsked && (s.ordersQuietUntil ?? 0) > nowMs) return;

  const inputs: OrderInputs = s.orders;
  const open: OpenOrder[] = mine.map((o) => ({
    id: o.id,
    side: o.side as "buy" | "sell",
    limit: o.limit,
    left: o.amountIn - o.filledIn,
    setFrom:
      setFrom[String(o.id)] ??
      (o.side === "buy"
        ? o.limit / (1 - inputs.buyBelowBps / 10_000)
        : o.limit / (1 + inputs.sellAboveBps / 10_000)),
  }));
  const stats = await hbarStats(SMART_DCA.averageDays, nowMs).catch(() => null);
  let intents = planOrders(inputs, open, prices.oraclePrice, stats);
  if (intents.length === 0) return;

  const f = stats ? await facts(kit, row, prices, stats, nowMs) : null;
  const usages: { purpose: string; usage: Usage }[] = [];
  let verdict: OrdersVerdict = { go: true, widenBps: 0, why: "", headlines: [] };
  const maxWiden = Math.max(
    0,
    Math.min(ORDER_MANAGER.maxDistanceBps - Math.max(inputs.buyBelowBps, inputs.sellAboveBps), 300),
  );
  if (f && !(await overBudget(kit, row.id))) {
    const made = await decideOrders(f, intents, maxWiden);
    usages.push({ purpose: "decide", usage: made.usage });
    verdict = made.verdict;
    if (verdict.widenBps > 0) intents = planOrders(inputs, open, prices.oraclePrice, stats, verdict.widenBps);
  }
  const memHash = f ? await sha256(canonicalJson({ knows: f.knows, saw: f.saw, learned: f.learned })) : null;
  const newsHash = f ? await sha256(canonicalJson(f.headlines)) : null;
  const feeds = [
    { src: "chainlink:HBAR/USD", price: prices.oraclePrice.toFixed(8), ms: nowMs },
    { src: `pool:${jobs.pool}`, price: prices.poolPrice.toFixed(8), ms: nowMs },
  ];

  if (!verdict.go) {
    const decided = await live.log.decide({
      outcome: "hold",
      action: "hold",
      market: "HBAR/USDC",
      size: null,
      px: prices.oraclePrice.toFixed(6),
      why: verdict.why || "Holding its orders where they are for now",
      checks: [],
      feeds,
      inputs: { intents, verdict, prices, stats },
      model: usages[0]?.usage.model ?? null,
      effort: usages[0]?.usage.effort ?? null,
      mem: memHash,
      news: newsHash,
      chance: null,
    });
    await kit.finishDecision(row.id, decided.id, usages, null, null);
    await kit.saw(row.id, decided.id, `Held its orders: ${verdict.why}`.slice(0, 220));
    await kit.patch(row.id, { ordersQuietUntil: nowMs + 15 * 60_000 });
    return;
  }

  const float = await floatOk(kit.network, row);
  const [allowance, rel] = await Promise.all([
    tokenAllowance(
      kit.network,
      row.ownerAccount as EntityId,
      jobs.OrderVault.id,
      NETWORK_CONFIG[kit.network].usdc,
    ).catch(() => 0),
    tokenRelationship(kit.network, row.ownerAccount as EntityId, NETWORK_CONFIG[kit.network].usdc).catch(
      () => null,
    ),
  ]);
  let creditLeft = Number(credit);
  let first = true;
  for (const intent of intents) {
    const sizeUsd = Math.min(inputs.sizeUsd, perOrderUsd);
    const tinybars =
      intent.kind === "place" && intent.side === "sell" ? Math.floor((sizeUsd / intent.limit) * TINYBARS) : 0;
    const checks = [
      {
        name: "per order (your grant)",
        limit: `≤ ${usd2(perOrderUsd)}`,
        value: usd2(sizeUsd),
        pass: inputs.sizeUsd <= perOrderUsd + 1e-9,
      },
      {
        name: "pool vs Chainlink",
        limit: `≤ ${jobs.maxGapBps / 100}%`,
        value: `${(prices.gapBps / 100).toFixed(2)}%`,
        pass: prices.gapBps <= jobs.maxGapBps,
      },
    ];
    let outcome: "act" | "asked" | "hold" | "blocked" =
      row.autonomy === "auto" ? "act" : row.autonomy === "ask" ? "asked" : "hold";
    let condition: string | null = row.autonomy === "watch" ? "agent-watch-only" : null;
    if (!float.ok) {
      outcome = "blocked";
      condition = "agent-out-of-hbar";
    } else if (
      intent.kind === "place" &&
      intent.side === "buy" &&
      Math.min(rel?.balance ?? 0, allowance) < sizeUsd * USDC
    ) {
      outcome = "blocked";
      condition = "orders-usdc-short";
      checks.push({
        name: "your USDC and allowance",
        limit: usd2(sizeUsd),
        value: `${usd2((rel?.balance ?? 0) / USDC)} · ${usd2(allowance / USDC)}`,
        pass: false,
      });
    } else if (intent.kind === "place" && intent.side === "sell" && creditLeft < tinybars) {
      outcome = "blocked";
      condition = "orders-hbar-credit-short";
      checks.push({
        name: "HBAR you left for sells",
        limit: `${(tinybars / TINYBARS).toFixed(2)} HBAR`,
        value: `${(creditLeft / TINYBARS).toFixed(2)} HBAR`,
        pass: false,
      });
    }
    const blockKey = `${intent.kind}:${intent.side}:${condition}`;
    if (outcome === "blocked" && (s.ordersBlocked?.[blockKey] ?? 0) > nowMs - 3_600_000) continue;
    const what =
      intent.kind === "place"
        ? `${intent.side === "buy" ? "Buy" : "Sell"} ${intent.side === "buy" ? usd2(sizeUsd) : `${(tinybars / TINYBARS).toFixed(2)} HBAR`} at ${px5(intent.limit)}`
        : intent.kind === "move"
          ? `Move #${intent.id} to ${px5(intent.limit)}`
          : `Cancel #${intent.id}`;
    const why = [first && verdict.why ? verdict.why : intent.why, outcome === "blocked" ? condition : null]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 200);
    const decided = await live.log.decide({
      outcome,
      action: `order_${intent.kind}`,
      market: `HBAR/USDC ${intent.side} · order vault`,
      size: intent.kind === "place" ? sizeUsd.toFixed(2) : null,
      px: intent.kind === "cancel" ? null : intent.limit.toFixed(6),
      why: outcome === "hold" ? `Watch only · would ${what.toLowerCase()}` : why,
      checks,
      feeds,
      inputs: { intent, verdict, prices, stats, condition, venue: "order_vault" },
      model: first ? (usages[0]?.usage.model ?? null) : null,
      effort: first ? (usages[0]?.usage.effort ?? null) : null,
      mem: memHash,
      news: newsHash,
      chance: null,
    });
    await kit.finishDecision(row.id, decided.id, first ? usages : [], null, null);
    first = false;
    await kit.saw(
      row.id,
      decided.id,
      `${outcome === "act" ? "" : `${outcome}: `}${what} · ${intent.why}`.slice(0, 220),
    );
    if (outcome === "blocked") {
      await kit.patch(row.id, { ordersBlocked: { ...(s.ordersBlocked ?? {}), [blockKey]: nowMs } });
      continue;
    }
    if (outcome === "hold") continue;
    const action = { ...intent, sizeUsd, tinybars, price: prices.oraclePrice };
    if (outcome === "asked") {
      await kit.ask({
        row,
        decisionId: decided.id,
        action: { kind: "orders", intent: action },
        summary: what,
        expiresMs: nowMs + AGENT_RULES.askTtlS * 1000,
      });
      continue;
    }
    if (intent.kind === "place" && intent.side === "sell") creditLeft -= tinybars;
    await executeOrder(kit, live, decided, action);
  }
  await kit.patch(row.id, { ordersQuietUntil: nowMs + 60_000 });
}

/** One order action on the vault from the agent's account, then its execution record. */
export async function executeOrder(
  kit: JobKit,
  live: JobLive,
  decided: Decided,
  a: OrderIntent & { sizeUsd: number; tinybars: number; price: number },
): Promise<void> {
  const jobs = jobsOf(kit.network) as JobsDeployment;
  const owner = live.row.ownerEvm as Hex;
  const seq = BigInt(decided.sequence);
  const limitE8 = (x: number) => BigInt(Math.round(x * E8));
  const data =
    a.kind === "place"
      ? a.side === "buy"
        ? encodeFunctionData({
            abi: orderVaultAbi,
            functionName: "placeBuy",
            args: [owner, limitE8(a.limit), BigInt(Math.floor(a.sizeUsd * USDC)), 0n, seq],
          })
        : encodeFunctionData({
            abi: orderVaultAbi,
            functionName: "placeSell",
            args: [owner, limitE8(a.limit), BigInt(a.tinybars), 0n, seq],
          })
      : a.kind === "move"
        ? encodeFunctionData({
            abi: orderVaultAbi,
            functionName: "move",
            args: [BigInt(a.id), limitE8(a.limit), 0n, seq],
          })
        : encodeFunctionData({ abi: orderVaultAbi, functionName: "cancel", args: [BigInt(a.id), seq] });
  const sent = await sendAs(kit, live, decided, jobs.OrderVault, orderVaultAbi as Abi, data);
  const placed = sent.logs.find((l) => l.eventName === "OrderPlaced");
  const newId = placed ? Number(placed.args.id) : null;
  let fill: string;
  if (!sent.ok) {
    fill =
      a.kind === "move" && sent.error?.includes("NotOpen")
        ? "Filled before the move · new order not placed"
        : `refused: ${sent.error}`;
  } else if (a.kind === "cancel") {
    fill = `Cancelled #${a.id}`;
  } else if (a.kind === "move") {
    fill = `Moved #${a.id} → #${newId} at ${px5(a.limit)}`;
  } else {
    fill = `Order #${newId} resting at ${px5(a.limit)} · order vault`;
  }
  await live.log.executed(decided, {
    status: sent.ok ? "done" : "refused",
    tx: sent.hash,
    fee: sent.fee,
    fill,
  });
  if (newId !== null) {
    const s = live.row.settings as JobSettings;
    await kit.patch(live.row.id, { ordersSetFrom: { ...(s.ordersSetFrom ?? {}), [String(newId)]: a.price } });
    await kit.db
      .update(schema.decisions)
      .set({ positionId: `order:${newId}` })
      .where(and(eq(schema.decisions.id, decided.id)));
  }
}
