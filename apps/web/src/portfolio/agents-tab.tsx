"use client";

import type { Network } from "@kakehiki/core";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ago, Sparkline, StatePill, signedUsd } from "@/agents/agent-home";
import { pictureUrl, useBudget, useMyAgents } from "@/agents/api";
import { SignInCard } from "@/agents/create-agent";
import { KIND } from "@/copy/agents";
import { PORTFOLIO } from "@/copy/web";
import { formatUsd } from "@/format";
import { ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { useHydrated } from "@/kit/use-hydrated";
import { useNow } from "@/live/clock";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import { type ActiveAccount, useConnections } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";
import { ConnectBanner } from "./connect-banner";

const A = PORTFOLIO.agents;
const OVERVIEW_ROWS = 3;

/** Portfolio › Agents (S08 check 9): every agent you made on this network, each opening its home. */
export function PortfolioAgents() {
  const hydrated = useHydrated();
  const { active, restoring } = useConnections();
  const { network } = useDeviceSettings();
  if (!hydrated) return <RowsSkeleton label={A.title} count={3} />;
  if (!active)
    return restoring ? (
      <p className="text-body-2 text-neutral2">{PORTFOLIO.reconnecting}</p>
    ) : (
      <ConnectBanner />
    );
  return <AgentsTable net={network} account={active} />;
}

/** Overview's Your agents: the first three, with the way to the rest; nothing at all for someone with none. */
export function OverviewAgents({ net, account }: { net: Network; account: ActiveAccount }) {
  const owner = useOwner(account, net);
  const mine = useMyAgents(net, owner.signedIn);
  const rows = (mine.data?.agents ?? []).filter((r) => r.agent.state !== "draft");
  if (!owner.signedIn || rows.length === 0) return null;
  return (
    <section className="pb-8">
      <div className="flex items-center justify-between pb-2">
        <h2 className="text-subheading-1 text-neutral1">{A.title}</h2>
        <Link
          href="/portfolio/agents"
          className="flex items-center gap-1 text-button-3 text-neutral2 hover:text-neutral1 [&_svg]:size-4"
        >
          {A.seeAll}
          <ArrowRight aria-hidden />
        </Link>
      </div>
      <ul className="flex flex-col">
        {rows.slice(0, OVERVIEW_ROWS).map((row) => (
          <AgentRow key={row.agent.id} row={row} compact />
        ))}
      </ul>
    </section>
  );
}

type Row = NonNullable<ReturnType<typeof useMyAgents>["data"]>["agents"][number];

function AgentsTable({ net, account }: { net: Network; account: ActiveAccount }) {
  const owner = useOwner(account, net);
  const mine = useMyAgents(net, owner.signedIn);
  if (!owner.signedIn) return <SignInCard net={net} account={account} owner={owner} />;
  if (mine.isPending) return <RowsSkeleton label={A.title} count={3} />;
  if (mine.isError) return <RetryNote text={A.readFailed} onRetry={() => void mine.refetch()} />;
  const rows = mine.data.agents.filter((r) => r.agent.state !== "draft");
  if (rows.length === 0)
    return (
      <div className="flex flex-col items-start gap-3">
        <EmptyNote className="self-stretch" title={A.empty} body={A.emptyBody} />
        <ButtonLink variant="branded" size="small" href="/agents/new">
          {A.create}
        </ButtonLink>
      </div>
    );
  return (
    <div>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)] gap-4 border-b border-surface3 px-2 pb-2 text-body-4 text-neutral2 max-md:hidden">
        <span>{A.columns.agent}</span>
        <span>{A.columns.status}</span>
        <span className="text-right">{A.columns.result}</span>
        <span className="text-right">{A.columns.budget}</span>
        <span className="text-right">{A.columns.active}</span>
      </div>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <AgentRow key={row.agent.id} row={row} />
        ))}
      </ul>
    </div>
  );
}

/** One agent: its face, name and kind, its state, its result with the week's line, its budget left today. */
function AgentRow({ row, compact = false }: { row: Row; compact?: boolean }) {
  const nowMs = useNow(0);
  const money = useMoney();
  const budget = useBudget(row.agent.id, row.agent.state !== "publishing");
  const left = budget.data
    ? budget.data.perDayUsd > 0
      ? A.budgetLeft(
          money(formatUsd(Math.max(0, budget.data.perDayUsd - budget.data.spentTodayUsd))),
          money(formatUsd(budget.data.perDayUsd)),
        )
      : A.noBudget
    : null;
  const result = (
    <span
      className={cn("text-body-2 tabular-nums", row.stats.pnlUsd < 0 ? "text-critical" : "text-neutral1")}
    >
      {money(signedUsd(row.stats.pnlUsd))}
    </span>
  );
  const who = (
    <span className="flex min-w-0 items-center gap-3">
      {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
      <img src={pictureUrl(row.agent)} alt="" className="size-10 shrink-0 rounded-full bg-surface2" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-body-2 text-neutral1">{row.agent.name}</span>
        <span className="truncate text-body-4 text-neutral2">
          {KIND[row.agent.kind].name} · {ago(row.stats.lastActiveMs, nowMs)}
        </span>
      </span>
    </span>
  );

  if (compact)
    return (
      <li className="border-t border-surface3 first:border-t-0">
        <Link
          href={`/agents/${row.agent.id}`}
          className="-mx-2 flex min-h-16 items-center justify-between gap-3 rounded-12 px-2 py-2 hover:bg-surface2"
        >
          {who}
          <span className="flex shrink-0 flex-col items-end gap-0.5">
            {result}
            <span className="text-body-4 text-neutral2">{left ?? " "}</span>
          </span>
        </Link>
      </li>
    );

  return (
    <li className="border-t border-surface3 first:border-t-0">
      <Link
        href={`/agents/${row.agent.id}`}
        className="-mx-0 grid min-h-18 items-center gap-x-4 gap-y-1 rounded-12 px-2 py-3 hover:bg-surface2 max-md:grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)]"
      >
        {who}
        <span className="max-md:justify-self-end">
          <StatePill state={row.agent.state} />
        </span>
        <span className="flex items-center justify-end gap-3 max-md:justify-start">
          <Sparkline points={row.stats.spark} className="max-lg:hidden" />
          {result}
        </span>
        <span className="text-right text-body-3 text-neutral2 tabular-nums">
          {left ?? <span aria-hidden className="inline-block h-4 w-20 animate-pulse rounded-8 bg-skeleton" />}
        </span>
        <span className="text-right text-body-3 text-neutral2 max-md:hidden">
          {ago(row.stats.lastActiveMs, nowMs)}
        </span>
      </Link>
    </li>
  );
}
