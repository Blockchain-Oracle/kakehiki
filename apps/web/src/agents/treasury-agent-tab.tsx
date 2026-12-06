"use client";

/**
 * A Treasury agent's own places on its home (acceptance/S06.md rows 10–11): the Treasury tab (the mix against its
 * band, what it is doing now, and its own proposals with their signatures, from the same read as the treasury's
 * page), the Overview's headline (the share of its settled proposals the owners executed), and its Rules (who holds
 * it to each term: Hedera's threshold key for every move, its own rules for the rest).
 */
import { TREASURY_AGENT, treasuryCapsUsed } from "@kakehiki/core";
import { CircleCheck, CircleDashed, Hourglass, TriangleAlert, Unplug } from "lucide-react";
import type { ReactNode } from "react";
import { ENFORCER, HOME } from "@/copy/agents";
import { TREASURY_AGENT_COPY as TA } from "@/copy/jobs";
import { formatUsd, formatUsdRounded } from "@/format";
import { ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { EmptyNote, RetryNote } from "@/kit/states";
import { type TreasuryView, useTreasury } from "@/treasury/api";
import { bandOf, holdingsOf, usdcShare, waitingFirst } from "@/treasury/model";
import { ProposalRow } from "@/treasury/proposal-row";
import { Balances } from "@/treasury/treasury-page";
import { hashscanAccount } from "@/wallet/sign";
import type { AgentStats, AgentView } from "./api";

type Terms = NonNullable<AgentView["treasury"]>;
type State = "in-band" | "under" | "over" | "waiting" | "no-price" | "empty" | "detached";

const TONE: Record<State, string> = {
  "in-band": "bg-success-secondary text-success",
  under: "bg-warning-secondary text-warning-ink",
  over: "bg-warning-secondary text-warning-ink",
  waiting: "bg-accent2 text-accent1-ink",
  "no-price": "bg-surface2 text-neutral2",
  empty: "bg-surface2 text-neutral1",
  detached: "bg-surface2 text-neutral2",
};

const ICON = {
  "in-band": CircleCheck,
  under: TriangleAlert,
  over: TriangleAlert,
  waiting: Hourglass,
  "no-price": CircleDashed,
  empty: CircleDashed,
  detached: Unplug,
} as const;

const pctOf = (share: number) => `${share.toFixed(1)}%`;

/** What it is doing now, from the treasury as it stands and its own proposals (the worker's rule, in words). */
function stateOf(agent: AgentView, view: TreasuryView, terms: Terms, waiting: number): State {
  if (view.agent?.id !== agent.id) return "detached";
  if (waiting > 0) return "waiting";
  const v = holdingsOf(view.balances);
  if (v.usd === null) return "no-price";
  const share = usdcShare(view.balances);
  if (share === null) return "empty";
  const band = bandOf(terms) as { lo: number; hi: number };
  if (share < band.lo) return "under";
  if (share > band.hi) return "over";
  return "in-band";
}

function stateLine(state: State, share: number | null, band: { lo: number; hi: number }): string {
  const s = share === null ? "–" : pctOf(share);
  switch (state) {
    case "in-band":
      return TA.home.states.inBand(s);
    case "under":
      return TA.home.states.under(s, band.lo);
    case "over":
      return TA.home.states.over(s, band.hi);
    case "waiting":
      return TA.home.states.waiting;
    case "no-price":
      return TA.home.states.noPrice;
    case "empty":
      return TA.home.states.empty;
    case "detached":
      return TA.home.states.detached;
  }
}

/** The Treasury tab's shape while the treasury is read: the banner, the mix beside the caps, its proposals. */
function TreasurySkeleton() {
  return (
    <div role="status" aria-busy className="flex animate-pulse flex-col gap-4" aria-label={TA.home.reading}>
      <div className="h-14 rounded-20 bg-surface2" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="h-56 rounded-20 bg-surface2" />
        <div className="h-56 rounded-20 bg-surface2" />
      </div>
      <div className="h-40 rounded-20 bg-surface2" />
      <p className="text-body-3 text-neutral2">{TA.home.reading}</p>
    </div>
  );
}

export function TreasuryAgentTab({ agent }: { agent: AgentView }) {
  if (!agent.treasury) return <EmptyNote title={TA.home.noTreasury} body={TA.home.noProposalsBody} />;
  return <TreasuryAgentBody agent={agent} terms={agent.treasury} />;
}

function TreasuryAgentBody({ agent, terms }: { agent: AgentView; terms: Terms }) {
  const query = useTreasury(agent.net, terms.account);
  if (query.isPending) return <TreasurySkeleton />;
  if (query.isError) return <RetryNote text={TA.home.readFailed} onRetry={() => void query.refetch()} />;
  const view = query.data;
  if (!view) return <EmptyNote title={TA.home.states.detached} body={TA.home.noTreasury} />;
  const mine = view.proposals.filter((p) => p.agentId === agent.id);
  const { waiting, settled } = waitingFirst(mine);
  const band = bandOf(terms) as { lo: number; hi: number };
  const state = stateOf(agent, view, terms, waiting.length);
  const Icon = ICON[state];
  return (
    <div className="flex flex-col gap-4">
      <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-20 p-4", TONE[state])}>
        <p className="flex items-center gap-2 text-body-2">
          <Icon aria-hidden className="size-5 shrink-0" />
          {stateLine(state, usdcShare(view.balances), band)}
        </p>
        <ButtonLink href={`/treasury/${view.accountId}`} size="small" emphasis="secondary">
          {TA.home.open}
        </ButtonLink>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Balances view={view} band={band} />
        </div>
        <Caps agent={agent} view={view} />
      </div>
      <section aria-label={TA.home.proposals} className="flex flex-col gap-3">
        <h2 className="text-subheading-1 text-neutral1">{TA.home.proposals}</h2>
        {mine.length === 0 ? (
          <div className="rounded-20 border border-surface3 p-5">
            <EmptyNote title={TA.home.noProposals} body={TA.home.noProposalsBody} />
          </div>
        ) : (
          <ul className="overflow-hidden rounded-20 border border-surface3">
            {[...waiting, ...settled].map((p) => (
              <ProposalRow key={p.scheduleId} view={view} p={p} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** What its day cap and budget have used, from its own proposals (the same count the worker's rule uses). */
function Caps({ agent, view }: { agent: AgentView; view: TreasuryView }) {
  const mine = view.proposals.filter((p) => p.agentId === agent.id);
  const used = treasuryCapsUsed(mine, Date.now());
  const perDay = agent.limits?.perDayUsd ?? 0;
  const budget = agent.limits?.budgetUsd ?? 0;
  const rows = [
    { label: TA.home.today, used: used.dayUsd, cap: perDay },
    { label: TA.home.total, used: used.totalUsd, cap: budget },
  ];
  return (
    <section aria-label={TA.home.caps} className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
      <h2 className="text-subheading-1 text-neutral1">{TA.home.caps}</h2>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.label} className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-2 text-body-3">
              <span className="text-neutral2">{r.label}</span>
              <span className="text-neutral1 tabular-nums">
                {TA.home.usedOf(formatUsd(r.used), formatUsd(r.cap))}
              </span>
            </span>
            <span className="flex h-1.5 overflow-hidden rounded-full bg-surface3">
              <span
                className={cn("h-full", r.used >= r.cap - 1e-9 ? "bg-warning" : "bg-accent1")}
                style={{ width: `${r.cap > 0 ? Math.min(100, (r.used / r.cap) * 100) : 0}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
      <p className="text-body-4 text-neutral2">{TA.home.capsHint}</p>
      <p className="border-surface3 border-t pt-3 text-body-4 text-neutral2">{TA.home.feesValue}</p>
    </section>
  );
}

/** The Overview's headline: the share of its settled proposals the owners executed, then the mix and what moved. */
export function TreasuryOverview({ agent, stats }: { agent: AgentView; stats: AgentStats | null }) {
  const m = stats?.measure ?? null;
  const terms = agent.treasury ?? null;
  const query = useTreasury(agent.net, terms?.account ?? null);
  const band = bandOf(terms);
  const share = query.data ? usdcShare(query.data.balances) : null;
  const executed = m?.executed ?? 0;
  const settled = m?.settled ?? 0;
  return (
    <>
      <div className="flex flex-col gap-1 rounded-20 border border-surface3 p-5">
        <span className="text-body-3 text-neutral2">{TA.home.overview.hint}</span>
        <span className="text-heading-2 tabular-nums">
          {m && m.value !== null ? `${Math.round(m.value * 100)}%` : "–"}
        </span>
        <span className="text-body-3 text-neutral2">
          {m && m.value !== null
            ? TA.home.overview.line(executed, settled, `${(m.driftBackPts ?? 0).toFixed(1)} pts`)
            : TA.home.overview.none}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          [
            TA.home.overview.share,
            share !== null && band ? TA.home.overview.shareValue(pctOf(share), band.lo, band.hi) : "–",
          ],
          [TA.home.overview.moved, formatUsdRounded(m?.volumeUsd ?? 0)],
          [TA.home.overview.proposals, String(m?.samples ?? 0)],
          [TA.home.overview.decisions, String(stats?.decisions ?? 0)],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 rounded-16 bg-surface2 px-4 py-3">
            <span className="text-body-4 text-neutral2">{label}</span>
            <span className="text-subheading-2 tabular-nums">{value}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** Its Rules: what it does in the owner's words, then each term with who holds it to it. */
export function TreasuryRules({ agent }: { agent: AgentView }) {
  const terms = agent.treasury ?? null;
  const query = useTreasury(agent.net, terms?.account ?? null);
  const view = query.data ?? null;
  const limits = agent.limits;
  const rows: { label: string; value: ReactNode; who: (keyof typeof ENFORCER)[] }[] = terms
    ? [
        {
          label: TA.home.treasury,
          value: (
            <HashscanLink href={hashscanAccount(agent.net, terms.account)}>
              {view ? `${view.name} · ${terms.account}` : terms.account}
            </HashscanLink>
          ),
          who: [],
        },
        {
          label: TA.home.ownersSign,
          value: view ? TA.home.ownersValue(view.threshold, view.owners.length) : "–",
          who: ["hedera"],
        },
        {
          label: TA.home.target,
          value: TA.home.targetValue(terms.targetUsdcPct, terms.driftPct),
          who: ["gate"],
        },
        { label: TA.limits.maxMove, value: formatUsd(terms.maxMoveUsd), who: ["gate"] },
        { label: TA.limits.perDay, value: formatUsd(limits?.perDayUsd ?? 0), who: ["gate"] },
        { label: TA.budget.total, value: formatUsd(limits?.budgetUsd ?? 0), who: ["gate"] },
        { label: TA.home.keep, value: TA.home.keepValue(TREASURY_AGENT.keepHbar), who: ["gate"] },
        { label: TA.home.expiry, value: TA.home.expiryValue, who: ["hedera", "gate"] },
        {
          label: TA.home.autonomy,
          value: TA.home.autonomyValue,
          who: ["hedera"],
        },
      ]
    : [];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
        <h2 className="text-subheading-1">{HOME.rules.title}</h2>
        {terms ? (
          <p className="text-body-2 text-neutral1">
            {TA.home.rules(
              terms.targetUsdcPct,
              terms.driftPct,
              formatUsd(terms.maxMoveUsd),
              formatUsd(limits?.perDayUsd ?? 0),
            )}
          </p>
        ) : (
          <p className="text-body-3 text-neutral2">{TA.home.noTreasury}</p>
        )}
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
        <p className="text-body-4 text-neutral2">
          {TA.home.checks(`${TREASURY_AGENT.checkEveryS / 60} minutes`)}
        </p>
      </section>
      {view ? <Caps agent={agent} view={view} /> : null}
    </div>
  );
}
