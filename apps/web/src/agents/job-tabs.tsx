"use client";

import { type Network, SMART_DCA } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Fuel, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { Mark } from "@/components/brand/Logo";
import { AGENTS, AUTONOMY_COPY, ENFORCER, HOME } from "@/copy/agents";
import { DCA_COPY, fmt, GUARDIAN_COPY, ORDERS_COPY } from "@/copy/jobs";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { formatUsd } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { Modal } from "@/kit/sheet";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { TokenLogo } from "@/kit/token-logo";
import { useNow } from "@/live/clock";
import type { JobView } from "@/server/jobs";
import { useConnections } from "@/wallet/active-account";
import { hashscanContract, hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { type AgentStats, type AgentView, agentKeys, pictureUrl, useBudget, useJob } from "./api";
import { prepareAddGas, prepareCancelOrder, prepareStopDca, prepareWithdrawHbar } from "./jobs-sign";

type DcaJob = Extract<JobView, { kind: "smart_dca" }>;
type OrdersJob = Extract<JobView, { kind: "order_manager" }>;
type Run = DcaJob["runs"][number];
export type Order = OrdersJob["orders"][number];

const TINYBARS = 1e8;
const ADD_GAS_HBAR = 10;
const hbar = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: x < 10 ? 4 : 2 });
const price = (x: number) => `$${x.toFixed(x < 1 ? 5 : 2)}`;
const gapText = (bps: number) => fmt.pct(Math.round(bps));

/** The owner's wallet, connected, ready to sign on its own path; null for anyone else. */
function useOwnerSigner(net: Network, ownerId: string) {
  const { all } = useConnections();
  const session = useWalletConnectSession();
  const account = all.find((a) => a.accountId === ownerId) ?? null;
  if (!account) return null;
  return {
    account,
    signer: { account, network: net, native: signsNative(account, session.hederaAccounts) },
    wallet: account.source === "test" ? null : account.wallet.name,
  };
}

function useRefreshJob(agent: AgentView) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: agentKeys.job(agent.id) });
    void queryClient.invalidateQueries({ queryKey: agentKeys.budget(agent.id) });
  };
}

/** The decision behind a row, as a link to its page on the agent's home. */
function WhyLink({
  agentId,
  why,
}: {
  agentId: string;
  why: { n: number; reason: string } | null | undefined;
}) {
  if (!why) return null;
  return (
    <Link
      href={`/agents/${agentId}/decisions/${why.n}`}
      className="text-body-3 text-neutral2 underline decoration-surface3 underline-offset-2 hover:text-neutral1"
    >
      {DCA_COPY.home.why}: {why.reason}
    </Link>
  );
}

/** A ring that fills as the period runs out, with the time left in it. */
function NextBuyRing({ dueMs, periodS, nowMs }: { dueMs: number; periodS: number; nowMs: number }) {
  const left = Math.max(0, dueMs - nowMs);
  const share = Math.min(1, 1 - left / (periodS * 1000));
  const r = 42;
  const c = 2 * Math.PI * r;
  const s = Math.floor(left / 1000);
  const text =
    left <= 0
      ? DCA_COPY.home.due
      : `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return (
    <div className="relative size-28 shrink-0">
      <svg viewBox="0 0 100 100" className="size-28 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="6" className="stroke-surface3" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="6"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - share)}
          strokeLinecap="round"
          className="stroke-accent1 transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-body-4 text-neutral2">{DCA_COPY.home.nextIn}</span>
        <span className="text-subheading-1 tabular-nums">{text}</span>
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-16 bg-surface2 px-4 py-3">
      <span className="text-body-4 text-neutral2">{label}</span>
      <span className="text-subheading-2 tabular-nums">{value}</span>
    </div>
  );
}

function GapLine({ prices, held }: { prices: JobView["prices"]; held: string }) {
  if (!prices) return null;
  const over = prices.gapBps > prices.maxGapBps;
  return (
    <p
      className={cn(
        "flex items-start gap-2 text-body-3",
        over ? "rounded-12 bg-warning-secondary p-3 text-warning-ink" : "text-neutral2",
      )}
    >
      {over ? <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> : null}
      <span>
        {DCA_COPY.home.gap(gapText(prices.gapBps))} · Chainlink {price(prices.oraclePrice)} · pool{" "}
        {price(prices.poolPrice)}
        {over ? ` · ${held}` : ""}
      </span>
    </p>
  );
}

/**
 * Smart DCA's Buys tab (flows/defi-jobs.md §1): the next buy's countdown and the size the rule expects at today's
 * price, the plan's budget and backstop deposit, then this week's buys, skips and backstop runs from DcaScheduler,
 * each with its decision and its HashScan link. The owner can add to the deposit or stop the plan.
 */
export function BuysTab({ agent, isOwner }: { agent: AgentView; isOwner: boolean }) {
  const query = useJob(agent.id, agent.accountId !== null);
  const nowMs = useNow(0);
  if (query.isPending) return <RowsSkeleton label={DCA_COPY.home.tab} />;
  if (query.isError) return <RetryNote text={DCA_COPY.home.tab} onRetry={() => void query.refetch()} />;
  const job = query.data;
  if (job.kind !== "smart_dca") return null;
  if (!job.plan) return <EmptyNote title={DCA_COPY.home.noPlan} />;
  const plan = job.plan;
  const runs = job.runs.filter((r) => r.kind !== "gas-charged");
  const gasUsed = job.runs.reduce((sum, r) => sum + (r.kind === "gas-charged" ? r.hbar : 0), 0);
  const runsLeft = plan.reserveHbar > 0 ? Math.floor(plan.gasDepositHbar / plan.reserveHbar) : 0;
  const period = SMART_DCA.periods.find((p) => p.seconds === plan.periodS)?.id ?? "daily";

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-4 rounded-20 border border-surface3 p-5">
        {plan.active ? (
          <div className="flex flex-wrap items-center gap-5">
            <NextBuyRing dueMs={plan.nextDueS * 1000} periodS={plan.periodS} nowMs={nowMs || job.atMs} />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-body-2 text-neutral1">
                {DCA_COPY.inputs.periods[period]} · {formatUsd(plan.baseUsd)} base · {fmt.mul(plan.minMul)}–
                {fmt.mul(plan.maxMul)}
              </span>
              {job.expected ? (
                <span className="text-body-3 text-neutral2">
                  {job.expected.action === "buy"
                    ? DCA_COPY.home.expected(formatUsd(job.expected.usd), job.expected.why)
                    : DCA_COPY.home.wouldSkip(job.expected.why)}
                </span>
              ) : null}
              <span className="text-body-4 text-neutral2">{DCA_COPY.budget.backstop}</span>
            </div>
          </div>
        ) : (
          <p className="text-body-2 text-neutral1">{DCA_COPY.home.stopped}</p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MiniStat label={DCA_COPY.home.stats.spent} value={formatUsd(plan.spentUsd)} />
          <MiniStat label={DCA_COPY.home.stats.left} value={formatUsd(plan.budgetLeftUsd)} />
          <MiniStat label={DCA_COPY.home.stats.buys} value={String(plan.buys)} />
          <MiniStat label={DCA_COPY.home.stats.deposit} value={`${hbar(plan.gasDepositHbar)} HBAR`} />
        </div>
        <p className="text-body-3 text-neutral2">
          {DCA_COPY.home.budget(formatUsd(plan.spentUsd), formatUsd(plan.budgetLeftUsd), plan.buys)} ·{" "}
          {DCA_COPY.home.deposit(hbar(plan.gasDepositHbar), runsLeft)}
          {gasUsed > 0 ? ` · ${DCA_COPY.home.gasUsed(hbar(gasUsed))}` : ""}
        </p>
        {plan.active && runsLeft <= 1 ? (
          <p className="flex items-start gap-2 rounded-12 bg-warning-secondary p-3 text-body-3 text-warning-ink">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {DCA_COPY.home.depositLow}
          </p>
        ) : null}
        <GapLine prices={job.prices} held={DCA_COPY.home.held} />
        {isOwner && plan.active ? <PlanActions agent={agent} planId={plan.planId} /> : null}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-subheading-2">{DCA_COPY.home.history}</h2>
        {runs.length === 0 ? (
          <EmptyNote title={DCA_COPY.home.empty} />
        ) : (
          <ol className="flex flex-col">
            {runs.map((r) => (
              <RunRow key={`${r.txHash}-${r.kind}`} agent={agent} run={r} baseUsd={plan.baseUsd} />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function RunRow({ agent, run, baseUsd }: { agent: AgentView; run: Run; baseUsd: number }) {
  const clock = useClock();
  let title: string;
  let tone: "done" | "quiet" | "warn" = "quiet";
  let detail: string | null = null;
  if (run.kind === "bought") {
    title = DCA_COPY.home.bought(hbar(run.hbarOut), formatUsd(run.usdIn), fmt.mul(run.usdIn / baseUsd));
    tone = "done";
    detail = [
      `at ${price(run.price)}`,
      DCA_COPY.home.venue[agent.net],
      run.byAgent ? null : DCA_COPY.home.byBackstop,
    ]
      .filter(Boolean)
      .join(" · ");
  } else if (run.kind === "skipped") {
    title = DCA_COPY.home.skipped;
    detail = run.decision ? null : (DCA_COPY.home.skipReasons[run.reason] ?? run.reason);
  } else if (run.kind === "gas-added") title = DCA_COPY.home.gasAdded(hbar(run.hbar));
  else if (run.kind === "backstop-failed") {
    title = DCA_COPY.home.backstopFailed;
    tone = "warn";
  } else if (run.kind === "stopped") {
    title = DCA_COPY.home.stoppedRow(
      DCA_COPY.home.stopReasons[run.reason] ?? run.reason,
      hbar(run.refundHbar),
    );
    tone = run.reason === "owner" || run.reason === "budget-used" ? "quiet" : "warn";
  } else if (run.kind === "opened") title = DCA_COPY.home.opened;
  else return null;
  return (
    <li className="flex flex-col gap-1 border-t border-surface3 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          className={cn(
            "text-body-2",
            tone === "done" ? "text-neutral1" : tone === "warn" ? "text-warning-ink" : "text-neutral1",
          )}
        >
          {title}
        </span>
        {detail ? <span className="text-body-3 text-neutral2">{detail}</span> : null}
        <span className="ml-auto flex items-center gap-3 text-body-4 text-neutral2">
          <span className="tabular-nums">{clock.ago(run.atMs)}</span>
          <HashscanLink href={hashscanTx(agent.net, run.txHash)}>HashScan</HashscanLink>
        </span>
      </div>
      {"decision" in run ? <WhyLink agentId={agent.id} why={run.decision} /> : null}
    </li>
  );
}

/** Add 10 HBAR to the plan's backstop deposit, or stop the plan (its deposit comes back). */
function PlanActions({ agent, planId }: { agent: AgentView; planId: number }) {
  const owner = useOwnerSigner(agent.net, agent.owner);
  const refresh = useRefreshJob(agent);
  const accountId = owner?.account.accountId ?? null;
  const gasFlow = useMoneyAction({ network: agent.net, accountId, action: "dca-gas" });
  const stopFlow = useMoneyAction({ network: agent.net, accountId, action: "dca-stop" });
  const [confirm, setConfirm] = useState<"gas" | "stop" | null>(null);
  if (!owner) return null;
  const busy = gasFlow.busy || stopFlow.busy;

  const addGas = async () => {
    const tinybars = BigInt(ADD_GAS_HBAR * TINYBARS);
    setConfirm(null);
    await gasFlow.run(
      {
        action: "dca-gas",
        network: agent.net,
        account: owner.account,
        token: "HBAR",
        amount: tinybars,
        to: agent.name,
        prepare: () => prepareAddGas(owner.signer, planId, tinybars),
      },
      { done: DCA_COPY.home.gasAdded(String(ADD_GAS_HBAR)), failed: DCA_COPY.home.addGas },
    );
    refresh();
  };
  const stop = async () => {
    setConfirm(null);
    await stopFlow.run(
      {
        action: "dca-stop",
        network: agent.net,
        account: owner.account,
        to: agent.name,
        prepare: () => prepareStopDca(owner.signer, planId),
      },
      { done: DCA_COPY.home.stopped, failed: DCA_COPY.home.stop },
    );
    refresh();
  };

  return (
    <div className="flex flex-col gap-2">
      <FlowStatus phase={stopFlow.phase ?? gasFlow.phase} wallet={owner.wallet} />
      <div className="flex flex-wrap gap-2">
        <Button
          size="small"
          emphasis="secondary"
          disabled={busy}
          loading={gasFlow.busy}
          onClick={() => setConfirm("gas")}
        >
          <Fuel aria-hidden />
          {DCA_COPY.home.addGas}
        </Button>
        <Button
          size="small"
          variant="critical"
          emphasis="tertiary"
          disabled={busy}
          loading={stopFlow.busy}
          onClick={() => setConfirm("stop")}
        >
          {DCA_COPY.home.stop}
        </Button>
      </div>
      <Modal
        open={confirm === "gas"}
        onOpenChange={(o) => setConfirm(o ? "gas" : null)}
        title={DCA_COPY.home.addGasTitle}
        description={DCA_COPY.home.addGasBody}
      >
        <Button variant="branded" size="large" fill onClick={() => void addGas()}>
          {owner.wallet ? `Sign in ${owner.wallet}` : "Sign with the test account"}
        </Button>
      </Modal>
      <Modal
        open={confirm === "stop"}
        onOpenChange={(o) => setConfirm(o ? "stop" : null)}
        title={DCA_COPY.home.stopTitle}
        description={DCA_COPY.home.stopConfirm}
      >
        <Button variant="critical" size="large" fill onClick={() => void stop()}>
          {DCA_COPY.home.stop}
        </Button>
      </Modal>
    </div>
  );
}

/**
 * The Order manager's Orders tab (flows/defi-jobs.md §2): its grant and the HBAR left for sells, then each order it
 * placed this week (Resting, Moved, Part filled, Filled, Cancelled, Held for safety) with its venue, who placed it,
 * its age, its decision and HashScan. The owner can cancel an open order or take their HBAR back.
 */
export function OrdersTab({ agent, isOwner }: { agent: AgentView; isOwner: boolean }) {
  const query = useJob(agent.id, agent.accountId !== null);
  const clock = useClock();
  const refresh = useRefreshJob(agent);
  if (query.isPending) return <RowsSkeleton label={ORDERS_COPY.home.tab} />;
  if (query.isError) return <RetryNote text={ORDERS_COPY.home.tab} onRetry={() => void query.refetch()} />;
  const job = query.data;
  if (job.kind !== "order_manager") return null;
  const { grant } = job;
  const live = grant.perOrderUsd > 0 && (grant.untilS === 0 || grant.untilS * 1000 > job.atMs);
  const open = job.orders.filter((o) => o.status === "open");
  const closed = job.orders.filter((o) => o.status !== "open");
  const held = job.prices !== null && job.prices.gapBps > job.prices.maxGapBps;

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
        {grant.perOrderUsd > 0 ? (
          <p className="text-body-2 text-neutral1">
            {ORDERS_COPY.home.grant(
              formatUsd(grant.perOrderUsd),
              grant.untilS === 0
                ? ORDERS_COPY.home.noEnd
                : ORDERS_COPY.home.endsOn(clock.dateTime(grant.untilS * 1000)),
            )}
          </p>
        ) : (
          <p className="text-body-2 text-neutral1">{ORDERS_COPY.home.noGrant}</p>
        )}
        {grant.perOrderUsd > 0 && !live ? (
          <p className="text-body-3 text-warning-ink">{ORDERS_COPY.home.grantEnded}</p>
        ) : null}
        {agent.orders ? (
          <p className="text-body-3 text-neutral2">
            {ORDERS_COPY.home.rules(
              agent.orders.sides.map((s) => (s === "buy" ? "a buy" : "a sell")).join(" and "),
              formatUsd(agent.orders.sizeUsd),
              fmt.pct(agent.orders.buyBelowBps),
              fmt.pct(agent.orders.sellAboveBps),
              fmt.pct(agent.orders.moveAfterBps),
            )}
          </p>
        ) : null}
        <CreditLine agent={agent} creditHbar={job.creditHbar} isOwner={isOwner} />
        <GapLine prices={job.prices} held={ORDERS_COPY.home.heldAll} />
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-subheading-2">{ORDERS_COPY.home.open}</h2>
        {open.length === 0 ? (
          <EmptyNote title={live ? ORDERS_COPY.home.empty : ORDERS_COPY.home.portfolioEmpty} />
        ) : (
          <ol className="flex flex-col">
            {open.map((o) => (
              <OrderRow
                key={o.id}
                net={agent.net}
                ownerId={agent.owner}
                order={o}
                oraclePrice={job.prices?.oraclePrice ?? null}
                held={held}
                placer={agent}
                canCancel={isOwner}
                onChanged={refresh}
              />
            ))}
          </ol>
        )}
      </section>
      {closed.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-subheading-2">{ORDERS_COPY.home.closed}</h2>
          <ol className="flex flex-col">
            {closed.map((o) => (
              <OrderRow
                key={o.id}
                net={agent.net}
                ownerId={agent.owner}
                order={o}
                oraclePrice={job.prices?.oraclePrice ?? null}
                held={false}
                placer={agent}
                canCancel={false}
                onChanged={refresh}
              />
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

/** HBAR the owner left on the vault for its sells, with Take it back. */
function CreditLine({
  agent,
  creditHbar,
  isOwner,
}: {
  agent: AgentView;
  creditHbar: number;
  isOwner: boolean;
}) {
  const owner = useOwnerSigner(agent.net, agent.owner);
  const refresh = useRefreshJob(agent);
  const flow = useMoneyAction({
    network: agent.net,
    accountId: owner?.account.accountId ?? null,
    action: "orders-hbar",
  });
  const [confirm, setConfirm] = useState(false);
  if (creditHbar <= 0) return null;
  const take = async () => {
    if (!owner) return;
    setConfirm(false);
    const tinybars = BigInt(Math.round(creditHbar * TINYBARS));
    await flow.run(
      {
        action: "orders-hbar",
        network: agent.net,
        account: owner.account,
        token: "HBAR",
        amount: tinybars,
        prepare: () => prepareWithdrawHbar(owner.signer, tinybars),
      },
      { done: ORDERS_COPY.home.withdrawTitle, failed: ORDERS_COPY.home.withdraw },
    );
    refresh();
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-body-3 text-neutral1">
          <TokenLogo symbol="HBAR" className="size-5" />
          {ORDERS_COPY.home.credit(hbar(creditHbar))}
        </span>
        {isOwner && owner ? (
          <Button size="small" emphasis="tertiary" loading={flow.busy} onClick={() => setConfirm(true)}>
            {ORDERS_COPY.home.withdraw}
          </Button>
        ) : null}
      </div>
      {owner ? <FlowStatus phase={flow.phase} wallet={owner.wallet} /> : null}
      <Modal
        open={confirm}
        onOpenChange={setConfirm}
        title={ORDERS_COPY.home.withdrawTitle}
        description={ORDERS_COPY.home.withdrawBody(hbar(creditHbar))}
      >
        <Button variant="branded" size="large" fill onClick={() => void take()}>
          {owner?.wallet ? `Sign in ${owner.wallet}` : "Sign with the test account"}
        </Button>
      </Modal>
    </div>
  );
}

/** The agent behind an order, for its name, picture and decision links; null when its owner placed it by hand. */
export interface Placer {
  id: string;
  name: string;
  evmAddress: string | null;
}

/** One order: its pair, side and state in words, venue, who placed it, age and HashScan; Cancel for its owner. */
export function OrderRow({
  net,
  ownerId,
  order,
  oraclePrice,
  held,
  placer,
  canCancel,
  onChanged,
}: {
  net: Network;
  ownerId: string;
  order: Order;
  oraclePrice: number | null;
  held: boolean;
  placer: Placer | null;
  canCancel: boolean;
  onChanged: () => void;
}) {
  const clock = useClock();
  const h = ORDERS_COPY.home;
  const side = order.side;
  const amount = side === "buy" ? formatUsd(order.amountIn) : `${hbar(order.amountIn)} HBAR`;
  const off = oraclePrice
    ? fmt.pct(Math.round((Math.abs(order.limit - oraclePrice) / oraclePrice) * 10_000))
    : "–";
  const filledShare = order.amountIn > 0 ? order.filledIn / order.amountIn : 0;
  const byAgent = placer !== null && order.placedBy.toLowerCase() === (placer.evmAddress ?? "").toLowerCase();

  let line: string;
  let tone: "open" | "done" | "quiet" | "warn" = "open";
  if (order.status === "open") {
    line =
      order.filledIn > 0
        ? h.partFilled(
            side === "buy" ? formatUsd(order.filledIn) : hbar(order.filledIn),
            side === "buy" ? formatUsd(order.amountIn) : `${hbar(order.amountIn)} HBAR`,
          )
        : h.resting(side, amount, price(order.limit), off);
    if (held) tone = "warn";
  } else if (order.status === "filled") {
    line = h.filled(
      price(order.limit),
      side === "buy" ? `${hbar(order.gotOut)} HBAR` : formatUsd(order.gotOut),
    );
    tone = "done";
  } else if (order.movedTo) {
    line = h.moved(price(order.limit), price(order.movedTo.limit), order.movedWhy?.reason ?? "");
    tone = "quiet";
  } else {
    const cancelledBy = order.cancelled?.by.toLowerCase();
    const who =
      cancelledBy === order.owner.toLowerCase()
        ? h.by.you
        : placer && cancelledBy === (placer.evmAddress ?? "").toLowerCase()
          ? placer.name
          : h.by.anyone;
    line = h.cancelledBy(who);
    tone = "quiet";
  }

  return (
    <li className="flex flex-col gap-1.5 border-t border-surface3 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="relative flex h-6 w-9 shrink-0" aria-hidden>
          <TokenLogo symbol="HBAR" className="absolute left-0 size-6" />
          <TokenLogo symbol="USDC" className="absolute left-3.5 size-6 rounded-full ring-2 ring-surface1" />
        </span>
        <span
          className={cn(
            "rounded-8 px-1.5 py-0.5 text-button-4",
            side === "buy" ? "bg-success/10 text-success" : "bg-critical/10 text-critical",
          )}
        >
          {side === "buy" ? "Buy" : "Sell"}
        </span>
        <span
          className={cn(
            "text-body-2",
            tone === "quiet" ? "text-neutral2" : tone === "warn" ? "text-warning-ink" : "text-neutral1",
          )}
        >
          {line}
        </span>
        <span className="ml-auto flex items-center gap-3 text-body-4 text-neutral2">
          <span className="flex items-center gap-1.5">
            <Mark size={16} />
            {h.vault}
          </span>
          {byAgent && placer ? (
            <Link
              href={`/agents/${placer.id}?tab=orders`}
              className="flex items-center gap-1.5 hover:text-neutral1"
            >
              {/* biome-ignore lint/performance/noImgElement: the agent's picture is served by its own route */}
              <img src={pictureUrl(placer)} alt="" className="size-4 rounded-full" />
              {placer.name}
            </Link>
          ) : (
            <span>{h.by.you}</span>
          )}
          <span className="tabular-nums">{clock.ago(order.placedAtMs)}</span>
          <HashscanLink href={hashscanTx(net, order.placedTx)}>HashScan</HashscanLink>
        </span>
      </div>
      {order.status === "open" ? (
        <div className="flex flex-wrap items-center gap-3">
          <div aria-hidden className="h-1.5 w-32 overflow-hidden rounded-full bg-surface3">
            <div className="h-full bg-accent1" style={{ width: `${Math.round(filledShare * 100)}%` }} />
          </div>
          <span className="text-body-4 text-neutral2 tabular-nums">
            {Math.round(filledShare * 100)}% {h.columns.filled.toLowerCase()}
          </span>
          {order.movedFrom ? (
            <span className="text-body-4 text-neutral2">{h.movedFrom(price(order.movedFrom.limit))}</span>
          ) : null}
          {held ? <span className="text-body-4 text-warning-ink">{h.held}</span> : null}
          {canCancel ? (
            <CancelOrder
              net={net}
              ownerId={ownerId}
              order={order}
              about={placer?.name ?? null}
              onChanged={onChanged}
            />
          ) : null}
        </div>
      ) : null}
      {placer ? <WhyLink agentId={placer.id} why={order.decision} /> : null}
    </li>
  );
}

function CancelOrder({
  net,
  ownerId,
  order,
  about,
  onChanged,
}: {
  net: Network;
  ownerId: string;
  order: Order;
  about: string | null;
  onChanged: () => void;
}) {
  const owner = useOwnerSigner(net, ownerId);
  const flow = useMoneyAction({
    network: net,
    accountId: owner?.account.accountId ?? null,
    action: "order-cancel",
  });
  const [confirm, setConfirm] = useState(false);
  if (!owner) return null;
  const cancel = async () => {
    setConfirm(false);
    await flow.run(
      {
        action: "order-cancel",
        network: net,
        account: owner.account,
        ...(about ? { to: about } : {}),
        prepare: () => prepareCancelOrder(owner.signer, order.id),
      },
      { done: ORDERS_COPY.home.cancelledBy(ORDERS_COPY.home.you), failed: ORDERS_COPY.home.cancel },
    );
    onChanged();
  };
  return (
    <span className="ml-auto flex items-center gap-2">
      {flow.phase && flow.phase.phase !== "done" ? (
        <FlowStatus phase={flow.phase} wallet={owner.wallet} />
      ) : null}
      <Button
        size="xsmall"
        variant="critical"
        emphasis="tertiary"
        loading={flow.busy}
        onClick={() => setConfirm(true)}
      >
        <X aria-hidden />
        {order.filledIn > 0 ? ORDERS_COPY.home.cancelRest : ORDERS_COPY.home.cancel}
      </Button>
      <Modal
        open={confirm}
        onOpenChange={setConfirm}
        title={ORDERS_COPY.home.cancelTitle}
        description={ORDERS_COPY.home.cancelBody}
      >
        <Button variant="critical" size="large" fill onClick={() => void cancel()}>
          {order.filledIn > 0 ? ORDERS_COPY.home.cancelRest : ORDERS_COPY.home.cancel}
        </Button>
      </Modal>
    </span>
  );
}

/** The Rules tab's line for a Smart DCA or Order manager agent, in the owner's terms. */
export function JobRulesLine({ agent, budgetLeftUsd }: { agent: AgentView; budgetLeftUsd: number | null }) {
  if (agent.kind === "smart_dca" && agent.dca) {
    const d = agent.dca;
    const period = DCA_COPY.inputs.periods[d.period] ?? d.period;
    const at = d.period === "hourly" ? "" : ` at ${String(d.atUtcHour).padStart(2, "0")}:00 UTC`;
    return (
      <p className="text-body-2 text-neutral1">
        {DCA_COPY.home.rules(
          formatUsd(d.baseUsd),
          period,
          at,
          fmt.mul(d.minMul),
          fmt.mul(d.maxMul),
          formatUsd(budgetLeftUsd ?? agent.limits?.budgetUsd ?? 0),
        )}
      </p>
    );
  }
  if (agent.kind === "liquidation_guardian" && agent.guardian) {
    const g = agent.guardian;
    return (
      <p className="text-body-2 text-neutral1">
        {GUARDIAN_COPY.home.rules(
          g.trigger.toFixed(2),
          g.target.toFixed(2),
          GUARDIAN_COPY.inputs.sources[g.source].toLowerCase(),
          formatUsd(agent.limits?.perTradeUsd ?? 0),
          formatUsd(budgetLeftUsd ?? agent.limits?.budgetUsd ?? 0),
        )}
      </p>
    );
  }
  if (agent.kind === "order_manager" && agent.orders) {
    const o = agent.orders;
    return (
      <p className="text-body-2 text-neutral1">
        {ORDERS_COPY.home.rules(
          o.sides.map((s) => (s === "buy" ? "a buy" : "a sell")).join(" and "),
          formatUsd(o.sizeUsd),
          fmt.pct(o.buyBelowBps),
          fmt.pct(o.sellAboveBps),
          fmt.pct(o.moveAfterBps),
        )}
      </p>
    );
  }
  return null;
}

/**
 * Rules for a Smart DCA or Order manager agent: what it does in the owner's words, then each limit with who holds it
 * to it (DcaScheduler's bounds and budget, the order vault's grant, a Hedera schedule, or its own rules), and the USDC
 * its contract may still draw on.
 */
export function JobRules({ agent, isOwner }: { agent: AgentView; isOwner: boolean }) {
  const budget = useBudget(agent.id, agent.accountId !== null);
  const b = budget.data;
  const plan = b?.job?.kind === "smart_dca" ? b.job.plan : null;
  const guard = b?.job?.kind === "liquidation_guardian" ? b.job.guard : null;
  const rows: { label: string; value: string; who: (keyof typeof ENFORCER)[] }[] = [];
  if (agent.kind === "smart_dca" && agent.dca) {
    const d = agent.dca;
    rows.push(
      { label: DCA_COPY.inputs.base, value: formatUsd(d.baseUsd), who: ["contract"] },
      {
        label: DCA_COPY.inputs.period,
        value: `${DCA_COPY.inputs.periods[d.period] ?? d.period}${d.period === "hourly" ? "" : ` · ${String(d.atUtcHour).padStart(2, "0")}:00 UTC`}`,
        who: ["contract", "hedera"],
      },
      {
        label: DCA_COPY.limits.range,
        value: `${fmt.mul(d.minMul)}–${fmt.mul(d.maxMul)} · ${formatUsd(d.baseUsd * d.minMul)}–${formatUsd(d.baseUsd * d.maxMul)}`,
        who: ["contract"],
      },
      { label: DCA_COPY.limits.floor, value: formatUsd(d.floorUsd), who: ["gate"] },
      {
        label: DCA_COPY.budget.total,
        value: plan
          ? `${formatUsd(plan.budgetLeftUsd)} left of ${formatUsd(plan.budgetLeftUsd + plan.spentUsd)}`
          : formatUsd(agent.limits?.budgetUsd ?? 0),
        who: ["contract"],
      },
      { label: "Backstop", value: DCA_COPY.budget.backstop, who: ["hedera"] },
    );
  } else if (agent.kind === "order_manager" && agent.orders) {
    const o = agent.orders;
    const grant = b?.job?.kind === "order_manager" ? b.job.grant : null;
    rows.push(
      {
        label: ORDERS_COPY.limits.size,
        value: formatUsd(grant?.perOrderUsd || o.sizeUsd),
        who: ["contract"],
      },
      {
        label: ORDERS_COPY.inputs.sides,
        value: o.sides.map((s) => ORDERS_COPY.inputs.side[s]).join(", "),
        who: ["gate"],
      },
      { label: ORDERS_COPY.inputs.buyBelow, value: fmt.pct(o.buyBelowBps), who: ["gate"] },
      { label: ORDERS_COPY.inputs.sellAbove, value: fmt.pct(o.sellAboveBps), who: ["gate"] },
      { label: ORDERS_COPY.inputs.moveAfter, value: fmt.pct(o.moveAfterBps), who: ["gate"] },
      { label: ORDERS_COPY.limits.open, value: ORDERS_COPY.limits.openValue, who: ["gate"] },
      {
        label: ORDERS_COPY.limits.ends,
        value:
          (grant?.untilS ?? 0) === 0
            ? ORDERS_COPY.home.noEnd
            : new Date((grant?.untilS ?? 0) * 1000).toISOString().slice(0, 10),
        who: ["contract"],
      },
      {
        label: "Fills",
        value: "At the order's price or better, never while the pool is 2% off Chainlink",
        who: ["contract"],
      },
    );
  }
  if (agent.kind === "liquidation_guardian" && agent.guardian) {
    const g = agent.guardian;
    rows.push(
      {
        label: GUARDIAN_COPY.home.trigger,
        value: (guard?.trigger ?? g.trigger).toFixed(2),
        who: ["contract"],
      },
      { label: GUARDIAN_COPY.home.target, value: (guard?.target ?? g.target).toFixed(2), who: ["contract"] },
      { label: GUARDIAN_COPY.inputs.source, value: GUARDIAN_COPY.inputs.sources[g.source], who: ["gate"] },
      {
        label: GUARDIAN_COPY.home.perAction,
        value: formatUsd(guard?.perActionUsd ?? agent.limits?.perTradeUsd ?? 0),
        who: ["contract"],
      },
      {
        label: GUARDIAN_COPY.budget.total,
        value: guard
          ? GUARDIAN_COPY.home.budgetValue(formatUsd(guard.budgetLeftUsd), formatUsd(guard.spentUsd))
          : formatUsd(agent.limits?.budgetUsd ?? 0),
        who: ["contract", "hedera"],
      },
      ...(g.source !== "repay"
        ? [
            {
              label: GUARDIAN_COPY.budget.hbar,
              value: `${g.hbarForTopUps} HBAR as WHBAR`,
              who: ["hedera"] as (keyof typeof ENFORCER)[],
            },
          ]
        : []),
      { label: "Checks", value: "Every 30 seconds; it acts only under the trigger", who: ["gate"] },
    );
  }
  rows.push({
    label: AUTONOMY_COPY[agent.autonomy].label,
    value: AUTONOMY_COPY[agent.autonomy][isOwner ? "line" : "seen"],
    who: ["gate"],
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
        <h2 className="text-subheading-1">{HOME.rules.title}</h2>
        <JobRulesLine agent={agent} budgetLeftUsd={plan?.budgetLeftUsd ?? guard?.budgetLeftUsd ?? null} />
        {b && !b.live && agent.state !== "publishing" ? (
          <p className="rounded-12 bg-warning-secondary p-3 text-body-3 text-warning-ink">
            {agent.kind === "smart_dca"
              ? DCA_COPY.home.noPlan
              : agent.kind === "liquidation_guardian"
                ? GUARDIAN_COPY.home.states.off
                : ORDERS_COPY.home.noGrant}
          </p>
        ) : null}
        <dl className="flex flex-col">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-surface3 py-2.5 first:border-t-0"
            >
              <dt className="text-body-3 text-neutral2">{r.label}</dt>
              <dd className="flex flex-wrap items-center justify-end gap-2 text-right text-body-2 text-neutral1">
                {r.value}
                {r.who.map((w) => (
                  <span key={w} className="rounded-8 bg-surface2 px-1.5 py-0.5 text-button-4 text-neutral2">
                    {ENFORCER[w]}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-subheading-1">{HOME.rules.budget}</h2>
          <span className="text-body-4 text-neutral2">{HOME.rules.enforced}</span>
        </div>
        {budget.isPending ? (
          <span className="h-16 animate-pulse rounded-12 bg-skeleton" />
        ) : b?.job ? (
          <div className="flex flex-col gap-1">
            <span className="text-heading-3 tabular-nums">{formatUsd(b.allowanceUsd)}</span>
            <span className="text-body-3 text-neutral2">
              {agent.kind === "smart_dca"
                ? DCA_COPY.budget.spender
                : agent.kind === "liquidation_guardian"
                  ? GUARDIAN_COPY.budget.spender
                  : ORDERS_COPY.budget.spender}
            </span>
            <HashscanLink
              href={hashscanContract(agent.net, b.job.spender.id)}
              className="font-mono text-body-4"
            >
              {b.job.spender.id}
            </HashscanLink>
          </div>
        ) : (
          <p className="text-body-3 text-neutral2">{HOME.rules.notLive}</p>
        )}
      </section>
    </div>
  );
}

/**
 * The Overview's headline for a Smart DCA or Order manager agent: its own measure (D12) in place of a trader's return,
 * then what it bought or filled, its decisions and what its thinking cost.
 */
export function JobOverview({ agent, stats }: { agent: AgentView; stats: AgentStats | null }) {
  const m = stats?.measure ?? null;
  const dca = agent.kind === "smart_dca";
  const words = dca ? AGENTS.kindMeasure.smart_dca : AGENTS.kindMeasure.order_manager;
  const value = m?.value ?? null;
  return (
    <>
      <div className="flex flex-col gap-1 rounded-20 border border-surface3 p-5">
        <span className="text-body-3 text-neutral2">{words.hint}</span>
        <span
          className={cn(
            "text-heading-2 tabular-nums",
            value === null ? "text-neutral2" : value >= 0 ? "text-success" : "text-critical",
          )}
        >
          {value === null ? "–" : `${value >= 0 ? "+" : "−"}${(Math.abs(value) * 100).toFixed(2)}%`}
        </span>
        <span className="text-body-3 text-neutral2">
          {m?.mine && m.benchmark
            ? dca
              ? `${DCA_COPY.home.overview.cost(price(m.mine))} · ${DCA_COPY.home.overview.average(price(m.benchmark))}`
              : `${ORDERS_COPY.home.overview.fill(price(m.mine))} · ${ORDERS_COPY.home.overview.placed(price(m.benchmark))}`
            : dca
              ? DCA_COPY.home.overview.none
              : ORDERS_COPY.home.overview.none}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <MiniStat
          label={dca ? DCA_COPY.home.stats.spent : ORDERS_COPY.home.overview.volume}
          value={formatUsd(m?.volumeUsd ?? 0)}
        />
        <MiniStat
          label={dca ? DCA_COPY.home.overview.hbar : ORDERS_COPY.home.overview.hbar}
          value={`${hbar(m?.hbar ?? 0)} HBAR`}
        />
        <MiniStat
          label={dca ? DCA_COPY.home.stats.buys : ORDERS_COPY.home.overview.filled}
          value={String(m?.samples ?? 0)}
        />
        <MiniStat label={DCA_COPY.home.overview.decisions} value={String(stats?.decisions ?? 0)} />
      </div>
    </>
  );
}
