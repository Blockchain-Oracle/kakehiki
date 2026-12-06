import * as hiero from "@hiero-ledger/sdk";
import {
  decideTreasury,
  hbarStats,
  planTreasury,
  type TreasuryPick,
  type TreasuryPlan,
  type TreasuryVerdict,
  type Usage,
} from "@kakehiki/agents";
import {
  canonicalJson,
  type EntityId,
  NETWORK_CONFIG,
  type Network,
  type ProposalMove,
  SMART_DCA,
  sha256,
  TREASURY,
  TREASURY_AGENT,
  TREASURY_FLOAT,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import {
  accountInfo,
  jobPrices,
  jobsOf,
  ownerPublicKey,
  proposalChange,
  proposalTx,
  scheduledMoveTx,
  swapMinOut,
  tokenAllowance,
  tokenRelationship,
} from "@kakehiki/hedera";
import { and, eq } from "drizzle-orm";
import type { Decided } from "./decisions";
import { agentClient } from "./identity";
import { facts, hbarHeadlines, type JobKit, type JobLive, overBudget } from "./jobs";

/*
 * The Treasury agent (acceptance/S06.md row 10): every check reads the treasury's balances and Chainlink's HBAR/USD;
 * when the USDC share has drifted past its owners' trigger and none of its own proposals is waiting, the rule sizes a
 * swap toward the target, the model decides with the news, the decision record goes to Hedera first, then the
 * `ScheduleCreate` from the agent's own account (its memo carries the decision's number), then the execution record
 * "Proposed · schedule 0.0.x · needs 2 of 3". When the schedule executes, fails, expires or is cancelled, the agent
 * writes what became of it, on the same decision. It never moves the money: only the owners' signatures do.
 */

type TreasuryRow = typeof schema.treasuries.$inferSelect;
type ProposalRow = typeof schema.treasuryProposals.$inferSelect;

interface TreasuryTerms {
  account: string;
  targetUsdcPct: number;
  driftPct: number;
  maxMoveUsd: number;
}

interface TreasurySettings {
  treasury?: TreasuryTerms;
  /** Until when a hold on the same drift (the model's, or a block) isn't written again. */
  treasuryQuietUntil?: number;
  treasuryStoppedLogged?: boolean;
  lastCheckMs?: number;
}

const TINYBARS = 1e8;
const USDC = 1e6;
const pct = (x: number) => `${x.toFixed(1)}%`;

/** The treasury's holdings as the rule reads them: HBAR, USDC, the router's USDC allowance, and Chainlink's price. */
export async function treasuryHoldings(
  network: Network,
  account: EntityId,
): Promise<{
  hbar: number;
  usdc: number;
  usdcAllowed: number;
  usdPerHbar: number;
  poolPrice: number;
  gapBps: number;
}> {
  const config = NETWORK_CONFIG[network];
  const jobs = jobsOf(network);
  if (!jobs) throw new Error(`No price contracts on ${network}`);
  const [info, usdc, allowed, prices] = await Promise.all([
    accountInfo(network, account),
    tokenRelationship(network, account, config.usdc),
    tokenAllowance(network, account, config.saucerswap.v2SwapRouter, config.usdc),
    jobPrices(network, jobs),
  ]);
  if (!info) throw new Error(`Treasury ${account} isn't on ${network}`);
  return {
    hbar: info.tinybars / TINYBARS,
    usdc: (usdc?.balance ?? 0) / USDC,
    usdcAllowed: allowed / USDC,
    usdPerHbar: prices.oraclePrice,
    poolPrice: prices.poolPrice,
    gapBps: prices.gapBps,
  };
}

export function treasuryPlanOf(
  terms: TreasuryTerms,
  h: Awaited<ReturnType<typeof treasuryHoldings>>,
  left: { dayLeftUsd?: number; budgetLeftUsd?: number } = {},
): TreasuryPlan {
  return planTreasury(
    {
      targetUsdcPct: terms.targetUsdcPct,
      driftPct: terms.driftPct,
      maxMoveUsd: terms.maxMoveUsd,
      keepHbar: TREASURY_AGENT.keepHbar,
      minMoveUsd: TREASURY_AGENT.minMoveUsd,
      allowanceUsd: TREASURY.defaultAllowanceUsd,
      ...left,
    },
    { hbar: h.hbar, usdc: h.usdc, usdPerHbar: h.usdPerHbar, usdcAllowed: h.usdcAllowed },
  );
}

/** A swap proposal's value in dollars, at the quote it was made at. */
function swapUsd(p: ProposalRow): number {
  if (p.move.kind !== "swap") return 0;
  if (p.move.from === "USDC") return Number(p.move.amountIn) / USDC;
  return (Number(p.move.amountIn) / TINYBARS) * (p.quote?.usdPerHbar ?? 0);
}

/**
 * What its owner's day cap and budget still allow: its swaps waiting or executed count against both (one that
 * expired, failed or was cancelled moved nothing).
 */
async function capsLeft(
  db: Db,
  agentId: string,
  limits: { perDayUsd?: number; budgetUsd?: number },
  nowMs: number,
): Promise<{ dayLeftUsd: number; budgetLeftUsd: number; usedDayUsd: number; usedUsd: number }> {
  const rows = await db
    .select()
    .from(schema.treasuryProposals)
    .where(eq(schema.treasuryProposals.agentId, agentId));
  const counted = rows.filter((p) => p.state === "waiting" || p.state === "executed");
  const usedUsd = counted.reduce((sum, p) => sum + swapUsd(p), 0);
  const usedDayUsd = counted
    .filter((p) => p.createdAt.getTime() >= nowMs - 86_400_000)
    .reduce((sum, p) => sum + swapUsd(p), 0);
  return {
    dayLeftUsd: Math.max(0, (limits.perDayUsd ?? Number.POSITIVE_INFINITY) - usedDayUsd),
    budgetLeftUsd: Math.max(0, (limits.budgetUsd ?? Number.POSITIVE_INFINITY) - usedUsd),
    usedDayUsd,
    usedUsd,
  };
}

/** The move a pick proposes, with the swap's minimum fixed at the quote less the slippage. */
export function moveOf(
  network: Network,
  pick: TreasuryPick,
  usdPerHbar: number,
  expiresAtS: number,
): Exclude<ProposalMove, { kind: "unknown" | "owners" }> {
  if (pick.kind === "allowance") {
    return {
      kind: "allowance",
      spender: NETWORK_CONFIG[network].saucerswap.v2SwapRouter,
      units: String(Math.round(pick.usd * USDC)),
    };
  }
  const amountIn =
    pick.from === "HBAR" ? BigInt(Math.floor(pick.hbar * TINYBARS)) : BigInt(Math.floor(pick.usd * USDC));
  return {
    kind: "swap",
    from: pick.from,
    amountIn: amountIn.toString(),
    minOut: swapMinOut(pick.from, amountIn, usdPerHbar).toString(),
    // It may run any time until the schedule expires; past that it can't run at all.
    deadlineS: expiresAtS,
  };
}

/** One wake of a Treasury agent: settle its own proposals, then read the mix, and propose when it drifted. */
export async function runTreasury(kit: JobKit, live: JobLive, ownerAsked: boolean): Promise<void> {
  const row = live.row;
  const s = row.settings as TreasurySettings;
  const nowMs = Date.now();
  const terms = s.treasury;
  if (!terms) return kit.patch(row.id, { lastCheckMs: nowMs });
  const network = kit.network;
  const [treasury] = await kit.db
    .select()
    .from(schema.treasuries)
    .where(and(eq(schema.treasuries.net, network), eq(schema.treasuries.accountId, terms.account)));

  // What became of its own proposals, written on the decision that made each.
  const own = await settleOwn(kit, live, treasury ?? null);
  await kit.patch(row.id, { lastCheckMs: nowMs });

  if (!treasury || treasury.agentId !== row.id) {
    if (s.treasuryStoppedLogged) return;
    const why = !treasury
      ? `Treasury ${terms.account} isn't listed here any more: the agent no longer proposes for it`
      : `Treasury ${terms.account} now has another Treasury agent: this one no longer proposes for it`;
    const decided = await live.log.decide({
      outcome: "hold",
      action: "hold",
      market: `HBAR/USDC treasury · ${terms.account}`,
      size: null,
      px: null,
      why,
      checks: [{ name: "treasury lists this agent", limit: "yes", value: "no", pass: false }],
      feeds: [],
      inputs: { treasury: terms.account, condition: "treasury-detached" },
      model: null,
    });
    await kit.saw(row.id, decided.id, why);
    await kit.db.update(schema.agents).set({ state: "stopped" }).where(eq(schema.agents.id, row.id));
    await kit.patch(row.id, { treasuryStoppedLogged: true, stoppedWhy: "treasury-detached" });
    return;
  }

  const h = await treasuryHoldings(network, treasury.accountId as EntityId);
  const caps = await capsLeft(
    kit.db,
    row.id,
    row.limits as { perDayUsd?: number; budgetUsd?: number },
    nowMs,
  );
  const plan = treasuryPlanOf(terms, h, { dayLeftUsd: caps.dayLeftUsd, budgetLeftUsd: caps.budgetLeftUsd });
  await kit.patch(row.id, {
    treasuryMix: {
      atMs: nowMs,
      hbar: h.hbar,
      usdc: h.usdc,
      usdPerHbar: h.usdPerHbar,
      sharePct: plan.sharePct,
      driftPts: plan.driftPts,
      totalUsd: plan.totalUsd,
    },
  });
  const market = `HBAR/USDC treasury · ${treasury.accountId}`;
  const feeds = [{ src: "chainlink:HBAR/USD", price: h.usdPerHbar.toFixed(8), ms: nowMs }];
  const waiting = own.find((p) => p.state === "waiting") ?? null;

  if (!plan.pick || waiting) {
    // Nothing to propose, or its last proposal still waits on the owners: written only when its owner asks.
    if (!ownerAsked) return;
    const why = waiting
      ? `${plan.sharePct === null ? "" : `USDC is ${pct(plan.sharePct)}: `}its proposal ${waiting.scheduleId} still waits for the owners' signatures, so it proposes nothing new`
      : plan.why;
    const decided = await live.log.decide({
      outcome: "hold",
      action: "hold",
      market,
      size: null,
      px: h.usdPerHbar.toFixed(6),
      why,
      checks: [
        ...plan.checks,
        {
          name: "its own proposal waiting",
          limit: "none",
          value: waiting ? waiting.scheduleId : "none",
          pass: !waiting,
        },
      ],
      feeds,
      inputs: {
        treasury: treasury.accountId,
        holdings: h,
        plan: { pick: plan.pick, sharePct: plan.sharePct, driftPts: plan.driftPts },
        condition: waiting ? "treasury-own-waiting" : plan.condition,
      },
      model: null,
    });
    await kit.saw(row.id, decided.id, `Checked on request: ${why}`.slice(0, 220));
    return;
  }

  // A drift it already held on (or couldn't act on) isn't written again every five minutes.
  if (!ownerAsked && (s.treasuryQuietUntil ?? 0) > nowMs) return;

  const info = await accountInfo(network, row.accountId as EntityId).catch(() => null);
  const floatHbar = (info?.tinybars ?? 0) / TINYBARS;
  const floatOk = floatHbar >= TREASURY_FLOAT.minToActHbar;
  const pick = plan.pick;
  const usages: { purpose: string; usage: Usage }[] = [];
  const nowStats = await hbarStats(SMART_DCA.averageDays, nowMs);
  const f = await facts(
    kit,
    row,
    { oraclePrice: h.usdPerHbar, poolPrice: h.poolPrice, gapBps: h.gapBps },
    nowStats,
    nowMs,
  );
  const memHash = await sha256(canonicalJson({ knows: f.knows, saw: f.saw, learned: f.learned }));
  const newsHash = await sha256(canonicalJson(f.headlines));
  let verdict: TreasuryVerdict = { action: "propose", why: plan.why, headlines: [] };
  let thought = false;
  // An allowance has no market call in it; a swap is the model's to weigh against the news.
  if (pick.kind === "swap" && floatOk && plan.sharePct !== null && !(await overBudget(kit, row.id))) {
    const made = await decideTreasury(
      f,
      {
        hbar: h.hbar,
        usdc: h.usdc,
        totalUsd: plan.totalUsd,
        sharePct: plan.sharePct,
        targetPct: terms.targetUsdcPct,
        driftPct: terms.driftPct,
      },
      { from: pick.from, usd: pick.usd, hbar: pick.hbar, shareAfter: pick.shareAfter },
    );
    usages.push({ purpose: "decide", usage: made.usage });
    verdict = made.verdict;
    thought = true;
  }

  const checks = [
    ...plan.checks,
    { name: "its own proposal waiting", limit: "none", value: "none", pass: true },
    {
      name: "agent HBAR for the proposal",
      limit: `≥ ${TREASURY_FLOAT.minToActHbar} HBAR`,
      value: `${floatHbar.toFixed(2)} HBAR`,
      pass: floatOk,
    },
  ];
  let outcome: "act" | "hold" | "blocked" = "act";
  let condition: string | null = null;
  let why = thought ? verdict.why : plan.why;
  if (!floatOk) {
    outcome = "blocked";
    condition = "agent-out-of-hbar";
    why = `${plan.why.split(":")[0]}, but the agent is out of HBAR for the proposal's fee (${floatHbar.toFixed(2)} HBAR): add HBAR to it`;
  } else if (verdict.action === "hold") {
    outcome = "hold";
  }
  const action =
    outcome !== "act" ? "hold" : pick.kind === "allowance" ? "treasury_allowance" : "treasury_swap";
  const decided = await live.log.decide({
    outcome,
    action,
    market,
    size: outcome === "act" ? pick.usd.toFixed(2) : null,
    px: h.usdPerHbar.toFixed(6),
    why,
    checks,
    feeds,
    inputs: {
      treasury: treasury.accountId,
      terms,
      holdings: h,
      plan: { pick, sharePct: plan.sharePct, driftPts: plan.driftPts, totalUsd: plan.totalUsd },
      caps,
      verdict,
      condition,
    },
    model: thought ? (usages[0]?.usage.model ?? null) : null,
    effort: thought ? (usages[0]?.usage.effort ?? null) : null,
    mem: memHash,
    news: newsHash,
    chance: null,
  });
  await kit.finishDecision(row.id, decided.id, usages, null, null);
  const verb = outcome === "act" ? "Proposing" : outcome === "blocked" ? "Blocked" : "Held";
  await kit.saw(row.id, decided.id, `${verb}: ${why}`.slice(0, 220));
  if (outcome !== "act") {
    await kit.patch(row.id, { treasuryQuietUntil: nowMs + TREASURY_AGENT.quietS * 1000 });
    return;
  }
  await kit.patch(row.id, { treasuryQuietUntil: 0 });
  await propose(kit, live, decided, treasury, pick, h.usdPerHbar);
}

/** The `ScheduleCreate` from the agent's account, its proposal row, and the execution record that says so. */
async function propose(
  kit: JobKit,
  live: JobLive,
  decided: Decided,
  treasury: TreasuryRow,
  pick: TreasuryPick,
  usdPerHbar: number,
): Promise<void> {
  const network = kit.network;
  const row = live.row;
  const nowMs = Date.now();
  const expiresAtS = Math.floor(nowMs / 1000) + TREASURY.expiry.defaultS;
  const move = moveOf(network, pick, usdPerHbar, expiresAtS);
  const holder =
    treasury.cancelBy === "app" ? null : treasury.owners.find((o) => o.accountId === treasury.cancelBy);
  const memo = `${row.name} · decision #${decided.n}`;
  const client = agentClient(network, row.accountId as EntityId, live.key);
  let txId = "";
  try {
    const tx = proposalTx(hiero, {
      network,
      treasury: treasury.accountId as EntityId,
      inner: scheduledMoveTx(hiero, network, treasury.accountId as EntityId, move),
      proposerKey: live.key.publicKey,
      cancelKey: holder ? ownerPublicKey(hiero, holder) : "app",
      expiresAtS,
      memo,
    });
    const frozen = tx.freezeWith(client);
    await frozen.sign(live.key);
    txId = frozen.transactionId?.toString() ?? "";
    const response = await frozen.execute(client);
    const record = await response.getRecordQuery().setValidateReceiptStatus(false).execute(client);
    const status = record.receipt.status.toString();
    const fee = (Number(record.transactionFee.toTinybars().toString()) / TINYBARS).toFixed(6);
    const scheduleId = record.receipt.scheduleId?.toString() ?? null;
    if (status !== "SUCCESS" || !scheduleId) {
      await live.log.executed(decided, { status: "refused", tx: txId, fee, fill: `refused: ${status}` });
      return;
    }
    await kit.db
      .insert(schema.treasuryProposals)
      .values({
        net: network,
        treasuryId: treasury.id,
        scheduleId,
        move,
        memo,
        proposedBy: row.accountId as string,
        agentId: row.id,
        decisionSeq: decided.n,
        createTx: txId,
        quote: { usdPerHbar, atMs: nowMs },
        expiresAt: new Date(expiresAtS * 1000),
      })
      .onConflictDoNothing();
    await live.log.executed(decided, {
      status: "done",
      tx: txId,
      fee,
      fill: `Proposed · schedule ${scheduleId} · needs ${treasury.threshold} of ${treasury.owners.length}`,
    });
  } catch (error) {
    // Nothing was proposed (or it can't be told): the record says it failed, with the network's words.
    const message = error instanceof Error ? error.message : String(error);
    await live.log.executed(decided, {
      status: "failed",
      tx: txId || null,
      fee: null,
      fill: `failed: ${message.slice(0, 120)}`,
    });
  } finally {
    client.close();
  }
}

/**
 * Its own proposals read back from the mirror; each one settled (executed, failed, expired, cancelled) gets its
 * outcome written once, as a second execution record on the decision that made it. Returns those still open.
 */
async function settleOwn(kit: JobKit, live: JobLive, treasury: TreasuryRow | null): Promise<ProposalRow[]> {
  const rows = await kit.db
    .select()
    .from(schema.treasuryProposals)
    .where(
      and(eq(schema.treasuryProposals.agentId, live.row.id), eq(schema.treasuryProposals.agentLogged, 0)),
    );
  const open: ProposalRow[] = [];
  for (let p of rows) {
    if (p.state === "waiting" && treasury) {
      const change = await proposalChange(kit.network, p, treasury.owners).catch(() => null);
      if (change) {
        const [updated] = await kit.db
          .update(schema.treasuryProposals)
          .set({ ...change, updatedAt: new Date() })
          .where(eq(schema.treasuryProposals.id, p.id))
          .returning();
        p = updated ?? { ...p, ...change };
      }
    }
    if (p.state === "waiting") {
      open.push(p);
      continue;
    }
    await writeOutcome(kit, live, p, treasury);
  }
  return open;
}

async function writeOutcome(
  kit: JobKit,
  live: JobLive,
  p: ProposalRow,
  treasury: TreasuryRow | null,
): Promise<void> {
  if (p.decisionSeq === null) return;
  const [d] = await kit.db
    .select({ id: schema.decisions.id, n: schema.decisions.n, seq: schema.decisions.decisionSeq })
    .from(schema.decisions)
    .where(and(eq(schema.decisions.agentId, live.row.id), eq(schema.decisions.n, p.decisionSeq)));
  if (!d) return;
  const decided: Decided = { id: d.id, n: d.n, sequence: d.seq ?? 0 };
  const who = p.signers.map((s) => s.accountId).join(", ") || "no owner";
  const of = treasury ? `${p.signers.length} of ${treasury.owners.length}` : `${p.signers.length}`;
  const fill =
    p.state === "executed"
      ? `Executed · schedule ${p.scheduleId} · signed by ${who} (${of})`
      : p.state === "failed"
        ? `Ran and failed · schedule ${p.scheduleId} · ${p.result ?? "no result"}`
        : p.state === "expired"
          ? `Expired unsigned · schedule ${p.scheduleId} · ${of} signed`
          : `Cancelled · schedule ${p.scheduleId}${p.cancelledBy ? ` by ${p.cancelledBy}` : ""}`;
  await live.log.executed(decided, {
    status: p.state === "executed" ? "done" : p.state === "failed" ? "failed" : "skipped",
    tx: p.executedTs ?? p.cancelTx ?? null,
    fee: null,
    fill,
  });
  await kit.db
    .update(schema.treasuryProposals)
    .set({ agentLogged: 1, updatedAt: new Date() })
    .where(eq(schema.treasuryProposals.id, p.id));
  await kit.saw(live.row.id, d.id, fill.slice(0, 220));
}

/**
 * The Create agent test read for a Treasury agent: the real treasury's mix now, what the rule would propose, and the
 * model's call on it with the owner's news sources. Nothing is written or sent.
 */
export async function testTreasuryRead(
  db: Db,
  network: Network,
  draft: { name: string; kind: string; persona: string; instructions: string; inputs: { sources: string[] } },
  terms: TreasuryTerms,
  owner: EntityId,
): Promise<{ result: Record<string, unknown>; costUsd: number }> {
  const nowMs = Date.now();
  const [treasury] = await db
    .select()
    .from(schema.treasuries)
    .where(and(eq(schema.treasuries.net, network), eq(schema.treasuries.accountId, terms.account)));
  if (!treasury) throw new Error(`Treasury ${terms.account} isn't listed on ${network}`);
  if (!treasury.owners.some((o) => o.accountId === owner))
    return { costUsd: 0, result: { job: "treasury", atMs: nowMs, condition: "treasury-not-owner" } };
  const h = await treasuryHoldings(network, treasury.accountId as EntityId);
  const plan = treasuryPlanOf(terms, h);
  const [stats, headlines] = await Promise.all([
    hbarStats(SMART_DCA.averageDays, nowMs),
    hbarHeadlines(db, nowMs, draft.inputs.sources),
  ]);
  const base = {
    job: "treasury",
    atMs: nowMs,
    treasury: {
      accountId: treasury.accountId,
      name: treasury.name,
      threshold: treasury.threshold,
      owners: treasury.owners.length,
    },
    holdings: h,
    plan: {
      pick: plan.pick,
      why: plan.why,
      condition: plan.condition,
      sharePct: plan.sharePct,
      driftPts: plan.driftPts,
      totalUsd: plan.totalUsd,
      checks: plan.checks,
    },
    stats,
    headlines,
  };
  if (plan.pick?.kind !== "swap" || plan.sharePct === null)
    return { costUsd: 0, result: { ...base, verdict: null } };
  const made = await decideTreasury(
    {
      name: draft.name,
      kind: draft.kind,
      persona: draft.persona as never,
      instructions: draft.instructions,
      oraclePrice: h.usdPerHbar,
      poolPrice: h.poolPrice,
      gapBps: h.gapBps,
      stats,
      headlines,
      knows: [],
      learned: [],
      saw: [],
      nowMs,
    },
    {
      hbar: h.hbar,
      usdc: h.usdc,
      totalUsd: plan.totalUsd,
      sharePct: plan.sharePct,
      targetPct: terms.targetUsdcPct,
      driftPct: terms.driftPct,
    },
    { from: plan.pick.from, usd: plan.pick.usd, hbar: plan.pick.hbar, shareAfter: plan.pick.shareAfter },
  );
  return { costUsd: made.usage.costUsd, result: { ...base, verdict: made.verdict, usage: made.usage } };
}
