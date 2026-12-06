"use client";

import {
  type Autonomy,
  BUILT_KINDS,
  CONDITIONS,
  ERC8004_IDENTITY,
  SEASON,
  USDC_DECIMALS,
} from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import {
  AudioLines,
  ChevronRight,
  Copy,
  MoreHorizontal,
  Pause,
  Play,
  RefreshCw,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { AGENTS, AUTONOMY_COPY, CREATE, DECISION, ENFORCER, HOME, KIND, STATE_COPY } from "@/copy/agents";
import { VOICE_COPY } from "@/copy/voice";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { formatUsd } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Button, ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Dropdown } from "@/kit/dropdown";
import { HashscanLink } from "@/kit/hashscan-link";
import { Segmented } from "@/kit/segmented";
import { Modal } from "@/kit/sheet";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { useArrivalTarget } from "@/kit/use-arrival";
import { notify } from "@/shell/alerts";
import { voiceActionDone } from "@/voice/cards";
import { openVoiceFor } from "@/voice/voice-root";
import { setSpendingLimit } from "@/wallet/account-actions";
import { useConnections } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";
import { hashscanAccount, hashscanTopic, hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import {
  type AgentAnswer,
  AgentRefusal,
  type AgentView,
  type AskView,
  type DecisionView,
  deleteAgent,
  type MemoryItem,
  pictureUrl,
  useAgent,
  useAgentControl,
  useAnswerAsk,
  useBudget,
  useDecisions,
  useMemory,
  useMemoryEdit,
} from "./api";
import { AgentSideLimits } from "./create-agent";
import { decisionBadge, decisionTitle, pct } from "./format";
import { GuardianOverview, GuardianTab } from "./guardian-tab";
import { BuysTab, JobOverview, JobRules, OrdersTab } from "./job-tabs";
import { prepareRevokePolicy, prepareSetPolicy } from "./policy";
import { isJobAgent } from "./publish-jobs";
import { PUBLISH_STEPS_COUNT, PublishProgress } from "./publish-progress";
import { TreasuryAgentTab, TreasuryOverview, TreasuryRules } from "./treasury-agent-tab";

const TABS = [
  "overview",
  "buys",
  "orders",
  "loan",
  "treasury",
  "decisions",
  "memory",
  "rules",
  "calls",
  "identity",
] as const;
type Tab = (typeof TABS)[number];

/**
 * A News trader's calls, a Smart DCA agent's buys, an Order manager's orders, a guardian's loan, a Treasury agent's
 * treasury: its work tab.
 */
function tabsFor(kind: AgentView["kind"]): readonly Tab[] {
  const work: Tab =
    kind === "smart_dca"
      ? "buys"
      : kind === "order_manager"
        ? "orders"
        : kind === "liquidation_guardian"
          ? "loan"
          : kind === "treasury"
            ? "treasury"
            : "calls";
  return ["overview", work, "decisions", "memory", "rules", "identity"];
}
const UNIT = 10 ** USDC_DECIMALS;

export function ago(ms: number | null, nowMs = Date.now()): string {
  if (ms === null) return AGENTS.never;
  const s = Math.max(0, Math.round((nowMs - ms) / 1000));
  if (s < 60) return AGENTS.ago.now;
  if (s < 3600) return AGENTS.ago.m(Math.floor(s / 60));
  if (s < 86_400) return AGENTS.ago.h(Math.floor(s / 3600));
  return AGENTS.ago.d(Math.floor(s / 86_400));
}

export function signedUsd(v: number): string {
  return `${v >= 0 ? "+" : "−"}${formatUsd(Math.abs(v))}`;
}

/**
 * An agent's home (flows/agents.md §2–§8, S03 check 13): who it is and whether it is live, in words; its asks on top;
 * Overview, Decisions, Memory, Rules (with the Budget card), Calls and Identity. Its owner (signed in) gets the
 * controls; anyone else gets the same page read-only with Copy.
 */
export function AgentHome({ id, initial }: { id: string; initial: AgentAnswer | null }) {
  const query = useAgent(id, initial);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const kind = query.data?.agent.kind ?? "news_trader";
  const tabs = tabsFor(kind);
  const tab = (tabs as readonly string[]).includes(params.get("tab") ?? "")
    ? (params.get("tab") as Tab)
    : "overview";
  const setTab = (next: Tab) =>
    router.replace(`${pathname}${next === "overview" ? "" : `?tab=${next}`}`, { scroll: false });
  const { active } = useConnections();
  const data = query.data;
  const owner = useOwner(
    active?.accountId === data?.agent.owner ? active : null,
    data?.agent.net ?? "testnet",
  );
  useArrivalTarget(params.get("ask") ? `ask-${params.get("ask")}` : null, !!data);

  if (!data) {
    if (query.isError) return <RetryNote text={HOME.crumb} onRetry={() => void query.refetch()} />;
    return <RowsSkeleton label={HOME.crumb} count={6} />;
  }
  const { agent, stats } = data;
  const isOwner = data.isOwner;
  const canSignIn = !isOwner && active?.accountId === agent.owner;
  const deleted = agent.state === "deleted";

  return (
    <div className="flex flex-col gap-6">
      <Header agent={agent} isOwner={isOwner} />
      <StatusLine agent={agent} lastActiveMs={stats?.lastActiveMs ?? null} />
      {canSignIn ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-20 bg-surface2 p-4">
          <p className="text-body-3 text-neutral1">{HOME.signIn}</p>
          <Button size="small" variant="branded" loading={owner.pending} onClick={() => void owner.signIn()}>
            {HOME.signInButton}
          </Button>
        </div>
      ) : !isOwner && !agent.isHouse && !deleted ? (
        <p className="text-body-3 text-neutral2">{HOME.readOnly}</p>
      ) : null}
      {isOwner ? <AskCards agent={agent} asks={data.asks} /> : null}
      {agent.state === "publishing" ? (
        <section className="rounded-20 border border-surface3 p-5">
          <h2 className="pb-3 text-subheading-1">{HOME.publishing}</h2>
          <PublishProgress agent={agent} />
        </section>
      ) : null}
      <div
        role="tablist"
        aria-label={agent.name}
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-surface3 px-1 [scrollbar-width:none] max-sm:[mask-image:linear-gradient(to_right,black_82%,transparent)] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              "shrink-0 border-b-2 px-3 py-2.5 text-button-2 transition-colors",
              tab === t
                ? "border-neutral1 text-neutral1"
                : "border-transparent text-neutral2 hover:text-neutral1",
            )}
          >
            {HOME.tabs[t]}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-w-0">
        {tab === "overview" ? (
          <Overview agent={agent} stats={stats} isOwner={isOwner} thinking={data.thinking ?? []} />
        ) : null}
        {tab === "decisions" ? <Decisions agent={agent} stats={stats} /> : null}
        {tab === "memory" ? <Memory agent={agent} isOwner={isOwner} /> : null}
        {tab === "rules" ? (
          agent.kind === "treasury" ? (
            <TreasuryRules agent={agent} />
          ) : isJobAgent(agent) ? (
            <JobRules agent={agent} isOwner={isOwner} />
          ) : (
            <Rules agent={agent} isOwner={isOwner} />
          )
        ) : null}
        {tab === "calls" ? <Calls agent={agent} held={stats?.held ?? 0} /> : null}
        {tab === "buys" ? <BuysTab agent={agent} isOwner={isOwner} /> : null}
        {tab === "orders" ? <OrdersTab agent={agent} isOwner={isOwner} /> : null}
        {tab === "loan" ? <GuardianTab agent={agent} isOwner={isOwner} /> : null}
        {tab === "treasury" ? <TreasuryAgentTab agent={agent} /> : null}
        {tab === "identity" ? <Identity agent={agent} /> : null}
      </div>
    </div>
  );
}

const PILL_TONE = {
  live: "text-success [&>span]:bg-success",
  warn: "text-warning-ink [&>span]:bg-warning",
  off: "text-neutral2 [&>span]:bg-neutral3",
  busy: "text-accent1-ink [&>span]:bg-accent1",
} as const;

export function StatePill({ state }: { state: string }) {
  const copy = STATE_COPY[state] ?? { label: state, tone: "off" as const };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full bg-surface2 px-2.5 py-1 text-button-4",
        PILL_TONE[copy.tone],
      )}
    >
      <span aria-hidden className="size-2 rounded-full" />
      {copy.label}
    </span>
  );
}

/** The House's own agent row: its kind is "house" in the table, outside the kinds people make. */
const isHouseItself = (agent: Pick<AgentView, "kind">) => (agent.kind as string) === "house";

export function KindChip({ agent }: { agent: Pick<AgentView, "kind" | "isHouse"> }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="rounded-8 bg-surface2 px-1.5 py-0.5 text-button-4 text-neutral2">
        {KIND[agent.kind].name}
      </span>
      {agent.isHouse && !isHouseItself(agent) ? (
        <span className="rounded-8 bg-accent2 px-1.5 py-0.5 text-button-4 text-accent1-ink">
          {AGENTS.house}
        </span>
      ) : null}
    </span>
  );
}

function Header({ agent, isOwner }: { agent: AgentView; isOwner: boolean }) {
  const control = useAgentControl(agent.id, agent.net);
  const params = useSearchParams();
  // A voice card's "Delete {name}" opens the same modal (`?do=delete`), with the name still to type.
  const [deleting, setDeleting] = useState(() => params.get("do") === "delete");
  const deleted = agent.state === "deleted";
  const share = async () => {
    const url = `${window.location.origin}/agents/${agent.id}`;
    try {
      if (navigator.share) await navigator.share({ title: agent.name, url });
      else {
        await navigator.clipboard.writeText(url);
        notify({ title: HOME.shared });
      }
    } catch {
      // The person closed the share sheet.
    }
  };
  return (
    <header className="flex flex-col gap-4">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-body-3 text-neutral2">
        <Link href="/agents" className="hover:text-neutral1">
          {HOME.crumb}
        </Link>
        <ChevronRight aria-hidden className="size-4 text-neutral3" />
        <span aria-current="page" className="text-neutral1">
          {agent.name}
        </span>
      </nav>
      {/* Under 640 px the identity takes the whole width and Share, Copy and the menu sit on their own row. */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center">
          {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
          <img
            src={pictureUrl(agent)}
            alt=""
            className="size-14 shrink-0 rounded-full bg-surface2 object-cover md:size-16"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="break-words text-subheading-1 text-neutral1 sm:truncate md:text-heading-3">
                {agent.name}
              </h1>
              <StatePill state={agent.state} />
              <KindChip agent={agent} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-3 text-neutral2">
              {agent.bio ? <span>{agent.bio}</span> : null}
              {!agent.isHouse ? (
                <span className="inline-flex items-center gap-1.5">
                  <AccountAvatar seed={agent.owner} className="size-4" />
                  {HOME.owner} {agent.owner}
                </span>
              ) : null}
              {agent.accountId ? (
                <HashscanLink
                  href={hashscanAccount(agent.net, agent.accountId)}
                  className="shrink-0 whitespace-nowrap font-mono"
                >
                  {agent.accountId}
                </HashscanLink>
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!deleted ? (
            <Button emphasis="secondary" size="small" onClick={() => openVoiceFor(agent.id)}>
              <AudioLines aria-hidden />
              {VOICE_COPY.talkTo(agent.name)}
            </Button>
          ) : null}
          <Button emphasis="tertiary" size="small" onClick={() => void share()}>
            <Share2 aria-hidden />
            {HOME.share}
          </Button>
          {/* Copy only a kind people can make: the House's own agent has no Create agent kind. */}
          {(BUILT_KINDS as readonly string[]).includes(agent.kind) ? (
            <ButtonLink emphasis="tertiary" size="small" href={`/agents/new?copy=${agent.id}`}>
              <Copy aria-hidden />
              {HOME.copy}
            </ButtonLink>
          ) : null}
          {isOwner && !deleted ? (
            <MoreMenu
              items={[
                agent.state === "paused" || agent.state === "stopped"
                  ? {
                      label: HOME.resume,
                      icon: <Play aria-hidden />,
                      onSelect: () => control.mutate({ action: "resume" }, { onError: toastRefusal }),
                    }
                  : {
                      label: HOME.pause,
                      icon: <Pause aria-hidden />,
                      disabled: agent.state !== "active",
                      onSelect: () => control.mutate({ action: "pause" }, { onError: toastRefusal }),
                    },
                {
                  label: HOME.delete,
                  icon: <Trash2 aria-hidden />,
                  critical: true,
                  disabled: agent.isHouse,
                  onSelect: () => setDeleting(true),
                },
              ]}
            />
          ) : null}
        </div>
      </div>
      {deleting && isOwner && !deleted ? (
        <DeleteModal agent={agent} onClose={() => setDeleting(false)} />
      ) : null}
    </header>
  );
}

type MenuItem = {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  critical?: boolean;
};

function MoreMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      title={HOME.more}
      className="w-[220px] p-1.5"
      trigger={
        <button
          type="button"
          aria-label={HOME.more}
          className="flex size-9 items-center justify-center rounded-full text-neutral2 hover:bg-surface1-hovered hover:text-neutral1 data-popup-open:bg-surface2 [&_svg]:size-5"
        >
          <MoreHorizontal aria-hidden />
        </button>
      }
    >
      <div role="menu" className="flex flex-col">
        {items.map((item) => (
          <button
            key={item.label}
            role="menuitem"
            type="button"
            disabled={item.disabled}
            onClick={() => {
              setOpen(false);
              item.onSelect();
            }}
            className={cn(
              "flex items-center gap-2.5 rounded-12 px-3 py-2.5 text-left text-button-3 hover:bg-surface1-hovered disabled:opacity-40 [&_svg]:size-4",
              item.critical ? "text-critical" : "text-neutral1",
            )}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
    </Dropdown>
  );
}

function toastRefusal(error: unknown) {
  const code = error instanceof AgentRefusal ? error.code : "unavailable";
  notify({ title: HOME.refused[code] ?? HOME.refused.unavailable });
}

function StatusLine({ agent, lastActiveMs }: { agent: AgentView; lastActiveMs: number | null }) {
  const clock = useClock();
  let line: string;
  if (agent.state === "publishing")
    line = AGENTS.status.publishing(
      Math.min(agent.publishStep + 1, PUBLISH_STEPS_COUNT),
      PUBLISH_STEPS_COUNT,
    );
  else if (agent.state === "active") {
    const checked = agent.lastCheckMs ?? (isHouseItself(agent) ? lastActiveMs : null);
    line = checked ? AGENTS.status.active(ago(checked)) : AGENTS.status.activeNew;
  } else if (agent.state === "paused") line = AGENTS.status.paused;
  else if (agent.state === "stopped")
    line =
      agent.stoppedWhy === "deleting"
        ? AGENTS.status.deleting
        : AGENTS.status.stopped(agent.stoppedWhy ?? "");
  else if (agent.state === "deleted")
    line = AGENTS.status.deleted(clock.dateTime(agent.deletedAtMs ?? Date.now()));
  else line = STATE_COPY[agent.state]?.label ?? agent.state;
  return (
    <p role="status" className="text-body-2 text-neutral1">
      {line}
      {agent.state === "active" ? (
        <span className="text-neutral2">
          {" · "}
          {agent.kind === "treasury" ? CREATE.publish.ownersSign : AUTONOMY_COPY[agent.autonomy].label}
        </span>
      ) : null}
    </p>
  );
}

function AskCards({ agent, asks }: { agent: AgentView; asks: AskView[] }) {
  const answer = useAnswerAsk(agent.net);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const shown = asks.filter((a) => a.state === "waiting" || now - a.atMs < 15 * 60_000);
  if (shown.length === 0) return null;
  return (
    <section aria-label={HOME.asks.title(agent.name)} className="flex flex-col gap-2">
      {shown.map((ask) => (
        <AskCard
          key={ask.id}
          ask={ask}
          nowMs={now}
          busy={answer.isPending && answer.variables?.askId === ask.id}
          onAnswer={(a) => answer.mutate({ agentId: ask.agentId, askId: ask.id, answer: a })}
        />
      ))}
    </section>
  );
}

export function AskCard({
  ask,
  nowMs,
  busy,
  onAnswer,
}: {
  ask: AskView;
  nowMs: number;
  busy: boolean;
  onAnswer: (answer: "approve" | "decline") => void;
}) {
  const left = Math.max(0, Math.round((ask.expiresAtMs - nowMs) / 1000));
  const waiting = ask.state === "waiting" && left > 0;
  const result =
    ask.state === "waiting" && left === 0
      ? HOME.asks.expired
      : ask.state === "expired"
        ? HOME.asks.expired
        : ask.state === "approved"
          ? ask.decidedOn && ask.decidedOn !== "web"
            ? HOME.asks.elsewhere(ask.decidedOn)
            : HOME.asks.approved
          : ask.state === "sent"
            ? HOME.asks.sent
            : ask.state === "declined"
              ? HOME.asks.declined
              : ask.state === "failed"
                ? HOME.asks.failed
                : null;
  return (
    <div
      id={`ask-${ask.id}`}
      className={cn(
        "flex scroll-mt-24 flex-wrap items-center justify-between gap-3 rounded-20 border p-4",
        waiting ? "border-accent1 bg-accent2" : "border-surface3",
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-body-4 text-neutral2">{HOME.asks.title(ask.agentName)}</span>
        <span className="text-body-1 text-neutral1">{ask.summary}</span>
        <span className="text-body-4 text-neutral2 tabular-nums">
          {waiting
            ? HOME.asks.expires(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`)
            : result}
        </span>
      </div>
      {waiting ? (
        <div className="flex gap-2">
          <Button emphasis="tertiary" size="small" disabled={busy} onClick={() => onAnswer("decline")}>
            {HOME.asks.decline}
          </Button>
          <Button variant="branded" size="small" loading={busy} onClick={() => onAnswer("approve")}>
            {HOME.asks.approve}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The House's own agent page: what it does, its decision counts, and the House page for its money (D46). */
function HouseOverview({ stats }: { stats: AgentAnswer["stats"] | null }) {
  const c = HOME.houseOverview;
  return (
    <div className="flex flex-col gap-4 rounded-20 border border-surface3 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-subheading-1">{c.title}</h2>
        <p className="max-w-[70ch] text-body-2 text-neutral2">{c.body}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label={HOME.stats.decisions} value={String(stats?.decisions ?? 0)} />
        <Stat label={c.acted} value={String(stats?.acted ?? 0)} />
        <Stat label={c.held} value={String((stats?.held ?? 0) + (stats?.blocked ?? 0))} />
      </div>
      <ButtonLink href="/house" emphasis="secondary" size="small" className="w-fit">
        {c.open}
        <ChevronRight aria-hidden />
      </ButtonLink>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "up" | "down";
}) {
  return (
    <div className="flex flex-col gap-1 rounded-16 bg-surface2 p-4" title={hint}>
      <span className="text-body-4 text-neutral2">{label}</span>
      <span
        className={cn(
          "text-heading-3 tabular-nums",
          tone === "up" ? "text-success" : tone === "down" ? "text-critical" : "text-neutral1",
        )}
      >
        {value}
      </span>
    </div>
  );
}

export function Sparkline({ points, className }: { points: number[]; className?: string }) {
  const min = Math.min(0, ...points);
  const max = Math.max(0, ...points);
  const span = max - min || 1;
  const path = points
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"}${(i / Math.max(points.length - 1, 1)) * 100},${30 - ((p - min) / span) * 28 - 1}`,
    )
    .join(" ");
  const last = points[points.length - 1] ?? 0;
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden className={cn("h-8 w-24", className)}>
      <line
        x1="0"
        x2="100"
        y1={30 - ((0 - min) / span) * 28 - 1}
        y2={30 - ((0 - min) / span) * 28 - 1}
        className="stroke-surface3"
        strokeDasharray="2 2"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={path}
        fill="none"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
        className={last >= 0 ? "stroke-success" : "stroke-critical"}
      />
    </svg>
  );
}

function Overview({
  agent,
  stats,
  isOwner,
  thinking,
}: {
  agent: AgentView;
  stats: AgentAnswer["stats"];
  isOwner: boolean;
  thinking: AgentAnswer["thinking"];
}) {
  const control = useAgentControl(agent.id, agent.net);
  const [confirmAuto, setConfirmAuto] = useState(false);
  const s = stats;
  const house = isHouseItself(agent);
  const setAutonomy = (next: Autonomy) => {
    if (next === "auto") {
      setConfirmAuto(true);
      return;
    }
    control.mutate({ action: "autonomy", autonomy: next }, { onError: toastRefusal });
  };
  return (
    <div className="flex flex-col gap-6">
      {agent.kind === "liquidation_guardian" ? (
        <GuardianOverview agent={agent} stats={s ?? null} />
      ) : agent.kind === "treasury" ? (
        <TreasuryOverview agent={agent} stats={s ?? null} />
      ) : isJobAgent(agent) ? (
        <JobOverview agent={agent} stats={s ?? null} />
      ) : house ? (
        <HouseOverview stats={s ?? null} />
      ) : null}
      <div
        className={cn(
          "flex flex-col gap-3 rounded-20 border border-surface3 p-5",
          (isJobAgent(agent) || house) && "hidden",
        )}
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-body-3 text-neutral2">{HOME.stats.result}</span>
            <span
              className={cn(
                "text-heading-2 tabular-nums",
                (s?.pnlUsd ?? 0) >= 0 ? "text-neutral1" : "text-critical",
              )}
            >
              {signedUsd(s?.pnlUsd ?? 0)}
            </span>
            <span className="text-body-3 text-neutral2">
              {pct(s?.returnPct ?? null)} · {AGENTS.measureHint}
            </span>
          </div>
          <Sparkline points={s?.spark ?? [0, 0]} className="h-16 w-48" />
        </div>
      </div>
      <div className={cn("grid grid-cols-2 gap-3 md:grid-cols-4", (isJobAgent(agent) || house) && "hidden")}>
        <Stat
          label={HOME.stats.brier}
          value={s?.brier === null || !s ? "–" : s.brier.toFixed(3)}
          hint={AGENTS.brierHint}
        />
        <Stat label={HOME.stats.winRate} value={pct(s?.winRate ?? null, 0)} />
        <Stat label={HOME.stats.drawdown} value={formatUsd(s?.maxDrawdownUsd ?? 0)} />
        <Stat label={HOME.stats.decisions} value={String(s?.decisions ?? 0)} />
        <Stat label={HOME.stats.calls} value={`${s?.won ?? 0}/${s?.resolved ?? 0}`} hint="won / resolved" />
        <Stat label={HOME.stats.thinking} value={`$${(s?.thinkingUsd ?? 0).toFixed(3)}`} />
      </div>
      {s && !s.ranked && !house ? (
        <p className="text-body-3 text-neutral2">{AGENTS.unranked(SEASON.minDecisionsToRank, s.decisions)}</p>
      ) : null}
      {isOwner && agent.state !== "deleted" ? (
        <div className="flex flex-col gap-3 rounded-20 border border-surface3 p-5" id="autonomy">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-subheading-1">{HOME.autonomy}</h2>
            <Button
              emphasis="secondary"
              size="small"
              disabled={agent.state !== "active" || control.isPending}
              onClick={() =>
                control.mutate(
                  { action: "check" },
                  { onSuccess: () => notify({ title: HOME.checkQueued }), onError: toastRefusal },
                )
              }
            >
              <RefreshCw aria-hidden />
              {HOME.checkNow}
            </Button>
          </div>
          {agent.kind === "treasury" ? (
            // Fixed: it only proposes, and the treasury's owners sign each move (kind-treasury-autonomy).
            <p className="flex items-center gap-2 text-body-2 text-neutral1">
              <Users aria-hidden className="size-4 shrink-0 text-neutral2" />
              {CONDITIONS["kind-treasury-autonomy"].copy}
            </p>
          ) : (
            <>
              <Segmented
                label={HOME.autonomy}
                value={agent.autonomy}
                onValueChange={setAutonomy}
                options={(["watch", "ask", "auto"] as const).map((a) => ({
                  value: a,
                  label: AUTONOMY_COPY[a].label,
                }))}
              />
              <p className="text-body-3 text-neutral2">{AUTONOMY_COPY[agent.autonomy].line}</p>
            </>
          )}
        </div>
      ) : null}
      {isOwner || agent.isHouse ? <AskAgentCard agent={agent} /> : null}
      {house ? null : <ThinkingPaidCard agent={agent} rows={thinking} />}
      <Modal
        open={confirmAuto}
        onOpenChange={setConfirmAuto}
        title={AUTONOMY_COPY.auto.label}
        description={HOME.autonomyAuto(
          agent.limits
            ? `${formatUsd(agent.limits.perTradeUsd)} a call · ${formatUsd(agent.limits.perDayUsd)} a day · ${formatUsd(agent.limits.budgetUsd)} budget`
            : "",
        )}
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button emphasis="tertiary" size="medium" onClick={() => setConfirmAuto(false)}>
            {HOME.cancel}
          </Button>
          <Button
            variant="branded"
            size="medium"
            loading={control.isPending}
            onClick={() =>
              control.mutate(
                { action: "autonomy", autonomy: "auto" },
                { onSettled: () => setConfirmAuto(false), onError: toastRefusal },
              )
            }
          >
            {HOME.confirm}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

/** "decision 12" in an answer opens decision 12. */
function withDecisionLinks(agentId: string, text: string): ReactNode[] {
  const parts = text.split(/(decision \d+)/gi);
  let at = 0;
  return parts.map((part) => {
    // Where the part starts in the answer: a key that stays with it.
    const from = at;
    at += part.length;
    const m = /^decision (\d+)$/i.exec(part);
    return m ? (
      <Link
        key={from}
        href={`/agents/${agentId}/decisions/${m[1]}`}
        className="text-accent1-ink hover:underline"
      >
        {part}
      </Link>
    ) : (
      part
    );
  });
}

/** "Ask {name}": questions about it, answered from its own records by the same brain that decides. */
function AskAgentCard({ agent }: { agent: AgentView }) {
  const [turns, setTurns] = useState<{ role: "user" | "assistant"; text: string; costUsd?: number }[]>([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = async (question: string) => {
    const q = question.trim();
    if (q.length < 2 || pending) return;
    setPending(true);
    setError(null);
    const history = turns.map(({ role, text: t }) => ({ role, text: t }));
    setTurns((all) => [...all, { role: "user", text: q }]);
    setText("");
    try {
      const res = await fetch(`/api/agents/${agent.id}/ask-agent`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, history }),
      });
      const body = (await res.json()) as { text?: string; costUsd?: number; error?: string };
      if (!res.ok || !body.text) {
        setError(HOME.askAgent.refused[body.error ?? ""] ?? HOME.askAgent.refused.unavailable ?? null);
        setTurns((all) => all.slice(0, -1));
        setText(q);
      } else {
        setTurns((all) => [...all, { role: "assistant", text: body.text as string, costUsd: body.costUsd }]);
      }
    } catch {
      setError(HOME.askAgent.refused.unavailable ?? null);
      setTurns((all) => all.slice(0, -1));
      setText(q);
    } finally {
      setPending(false);
    }
  };
  return (
    <section
      className="flex flex-col gap-3 rounded-20 border border-surface3 p-5"
      aria-label={HOME.askAgent.title(agent.name)}
    >
      <div className="flex flex-col gap-0.5">
        <h2 className="text-subheading-1">{HOME.askAgent.title(agent.name)}</h2>
        <p className="text-body-3 text-neutral2">{HOME.askAgent.hint}</p>
      </div>
      {turns.length > 0 ? (
        <ol className="flex flex-col gap-2" aria-live="polite">
          {turns.map((t, i) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: a conversation only grows at its end
              key={i}
              className={cn(
                "max-w-[85%] rounded-16 px-3 py-2 text-body-2",
                t.role === "user"
                  ? "self-end bg-accent2 text-neutral1"
                  : "self-start bg-surface2 text-neutral1",
              )}
            >
              {t.role === "assistant" ? withDecisionLinks(agent.id, t.text) : t.text}
              {t.costUsd !== undefined ? (
                <span className="block pt-1 text-body-4 text-neutral2">
                  {HOME.askAgent.cost(`$${t.costUsd.toFixed(4)}`)}
                </span>
              ) : null}
            </li>
          ))}
          {pending ? (
            <li className="self-start rounded-16 bg-surface2 px-3 py-2 text-body-3 text-neutral2">
              {HOME.askAgent.thinking}…
            </li>
          ) : null}
        </ol>
      ) : (
        <div className="flex flex-wrap gap-2">
          {(HOME.askAgent.kindSuggestions[agent.kind] ?? HOME.askAgent.suggestions).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void ask(s)}
              className="rounded-full border border-surface3 px-3 py-1.5 text-button-3 text-neutral2 hover:text-neutral1"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <label className="sr-only" htmlFor={`ask-${agent.id}`}>
          {HOME.askAgent.title(agent.name)}
        </label>
        <input
          id={`ask-${agent.id}`}
          value={text}
          maxLength={400}
          onChange={(e) => setText(e.target.value)}
          placeholder={HOME.askAgent.placeholder}
          className="min-w-0 flex-1 rounded-16 border border-surface3 bg-surface1 px-4 py-2.5 text-body-2 text-neutral1 outline-none focus:border-accent1"
        />
        <Button type="submit" emphasis="secondary" size="medium" disabled={pending || text.trim().length < 2}>
          {HOME.askAgent.send}
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-body-3 text-critical">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/** Its thinking paid to the House, day by day (R55): each a transfer from its own account anyone can open. */
function ThinkingPaidCard({ agent, rows }: { agent: AgentView; rows: AgentAnswer["thinking"] }) {
  const clock = useClock();
  return (
    <section className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-subheading-1">{HOME.thinkingPaid.title}</h2>
        <p className="text-body-3 text-neutral2">{HOME.thinkingPaid.hint}</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-body-3 text-neutral2">{HOME.thinkingPaid.none}</p>
      ) : (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li
              key={r.day}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-surface3 py-2 text-body-3 first:border-t-0"
            >
              <span className="text-neutral1">{clock.utcDay(r.day)}</span>
              <span className="text-neutral2 tabular-nums">
                {HOME.thinkingPaid.row(`$${r.usd.toFixed(4)}`, r.hbar.toFixed(6))}
              </span>
              {r.state === "done" && r.tx ? (
                <HashscanLink href={hashscanTx(agent.net, r.tx)}>HashScan</HashscanLink>
              ) : (
                <span className="text-neutral3">
                  {r.state === "sending" ? HOME.thinkingPaid.sending : HOME.thinkingPaid.failed}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Decisions({ agent, stats }: { agent: AgentView; stats: AgentAnswer["stats"] }) {
  const [filter, setFilter] = useState<DecisionView["outcome"] | "all">("all");
  const query = useDecisions(agent.id, filter);
  const clock = useClock();
  const rows = query.data?.pages.flatMap((p) => p.rows) ?? [];
  const counts: Record<string, number | undefined> = {
    all: stats?.decisions,
    act: stats?.acted,
    hold: stats?.held,
    blocked: stats?.blocked,
    asked: stats?.asked,
  };
  const byDay = useMemo(() => {
    const groups: { day: string; rows: DecisionView[] }[] = [];
    for (const row of rows) {
      const day = clock.monthDay(row.atMs);
      const last = groups[groups.length - 1];
      if (last?.day === day) last.rows.push(row);
      else groups.push({ day, rows: [row] });
    }
    return groups;
  }, [rows, clock]);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(["all", "act", "hold", "blocked", "asked"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-button-4",
                filter === f ? "border-neutral1 bg-surface2 text-neutral1" : "border-surface3 text-neutral2",
              )}
            >
              {HOME.decisions[f]}
              {counts[f] ? <span className="pl-1 text-neutral3 tabular-nums">{counts[f]}</span> : null}
            </button>
          ))}
        </div>
        {agent.decisionTopicId ? (
          <HashscanLink href={hashscanTopic(agent.net, agent.decisionTopicId)}>
            {HOME.decisions.topic}
          </HashscanLink>
        ) : null}
      </div>
      {query.isPending ? (
        <RowsSkeleton label={HOME.tabs.decisions} />
      ) : query.isError ? (
        <RetryNote text={HOME.decisions.failed} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyNote title={HOME.decisions.empty} body={HOME.decisions.emptyBody} />
      ) : (
        <div className="flex flex-col gap-4">
          {byDay.map((group) => (
            <section key={group.day} className="flex flex-col">
              <h3 className="pb-1 text-body-4 text-neutral2">{group.day}</h3>
              <ol className="flex flex-col">
                {group.rows.map((d) => (
                  <DecisionRow key={d.id} agent={agent} d={d} />
                ))}
              </ol>
            </section>
          ))}
          {query.hasNextPage ? (
            <Button
              emphasis="tertiary"
              size="small"
              className="self-center"
              loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {HOME.decisions.more}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

function DecisionRow({ agent, d }: { agent: AgentView; d: DecisionView }) {
  const clock = useClock();
  return (
    <li className="border-t border-surface3 first:border-t-0">
      <Link
        href={`/agents/${agent.id}/decisions/${d.n}`}
        className="flex flex-col gap-1 rounded-12 px-1 py-3 hover:bg-surface1-hovered"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-body-4 text-neutral2 tabular-nums">#{d.n}</span>
          <span className="text-body-2 text-neutral1">{decisionTitle(d)}</span>
          <span className={cn("rounded-8 px-1.5 py-0.5 text-button-4", decisionBadge(d).tone)}>
            {decisionBadge(d).label}
          </span>
          {d.chance !== null ? (
            <span className="text-body-4 text-neutral2 tabular-nums">{Math.round(d.chance * 100)}%</span>
          ) : null}
          <time
            className="ml-auto text-body-4 text-neutral2 tabular-nums"
            dateTime={new Date(d.atMs).toISOString()}
          >
            {clock.clock(d.atMs, true)}
          </time>
        </span>
        <span className="line-clamp-2 text-body-3 text-neutral2">{d.why}</span>
        <span className="flex flex-wrap gap-x-3 text-body-4 text-neutral2">
          {d.decisionSeq ? (
            <span>{HOME.decisions.record(d.decisionSeq)}</span>
          ) : (
            <span>{HOME.decisions.pending}</span>
          )}
          {d.executionState ? <span>{HOME.execution[d.executionState] ?? d.executionState}</span> : null}
          {d.grade ? <span>{HOME.graded}</span> : null}
        </span>
      </Link>
    </li>
  );
}

function Memory({ agent, isOwner }: { agent: AgentView; isOwner: boolean }) {
  const query = useMemory(agent.id);
  const edit = useMemoryEdit(agent.id);
  const [teach, setTeach] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [disagree, setDisagree] = useState<{ id: string; text: string } | null>(null);
  const [forgetAll, setForgetAll] = useState(false);
  const items = query.data?.items ?? [];
  const run = (body: Record<string, unknown>, after?: () => void) =>
    edit.mutate(body, { onSuccess: () => after?.(), onError: toastRefusal });
  const section = (kind: MemoryItem["kind"], title: string, hint: string, actions: ReactNode = null) => {
    const list = items.filter((i) => i.kind === kind);
    return (
      <section className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-subheading-1">{title}</h2>
          <p className="text-body-3 text-neutral2">{hint}</p>
        </div>
        {actions}
        {list.length === 0 ? (
          <p className="text-body-3 text-neutral2">{HOME.memory.empty}</p>
        ) : (
          <ul className="flex flex-col">
            {list.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-1 border-t border-surface3 py-2.5 first:border-t-0"
              >
                {editing?.id === item.id ? (
                  <div className="flex gap-2">
                    <input
                      className="min-w-0 flex-1 rounded-12 border border-surface3 bg-surface1 px-3 py-2 text-body-2"
                      value={editing.text}
                      maxLength={280}
                      onChange={(e) => setEditing({ id: item.id, text: e.target.value })}
                    />
                    <Button
                      size="small"
                      onClick={() =>
                        run({ action: "edit", id: item.id, text: editing.text }, () => setEditing(null))
                      }
                    >
                      {HOME.memory.save}
                    </Button>
                  </div>
                ) : (
                  <span
                    className={cn(
                      "text-body-2",
                      item.disputed ? "text-neutral3 line-through" : "text-neutral1",
                    )}
                  >
                    {item.text}
                  </span>
                )}
                <span className="flex flex-wrap items-center gap-x-3 text-body-4 text-neutral2">
                  <span>
                    {item.source === "owner"
                      ? HOME.memory.fromYou
                      : item.source === "grade"
                        ? HOME.memory.fromGrade
                        : HOME.memory.fromGate}
                    {" · "}
                    {ago(item.atMs)}
                  </span>
                  {item.disputed ? <span>{HOME.memory.disputed}</span> : null}
                  {item.decisionId ? null : null}
                  {isOwner ? (
                    <>
                      {kind === "knows" ? (
                        <button
                          type="button"
                          className="hover:text-neutral1"
                          onClick={() => setEditing({ id: item.id, text: item.text })}
                        >
                          {HOME.memory.edit}
                        </button>
                      ) : null}
                      {kind === "learned" && !item.disputed ? (
                        <button
                          type="button"
                          className="hover:text-neutral1"
                          onClick={() => setDisagree({ id: item.id, text: "" })}
                        >
                          {HOME.memory.disagree}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="hover:text-critical"
                        onClick={() => run({ action: "forget", id: item.id })}
                      >
                        {HOME.memory.forget}
                      </button>
                    </>
                  ) : null}
                </span>
                {disagree?.id === item.id ? (
                  <div className="flex gap-2">
                    <input
                      className="min-w-0 flex-1 rounded-12 border border-surface3 bg-surface1 px-3 py-2 text-body-2"
                      placeholder={HOME.memory.disagreePlaceholder}
                      value={disagree.text}
                      maxLength={280}
                      onChange={(e) => setDisagree({ id: item.id, text: e.target.value })}
                    />
                    <Button
                      size="small"
                      disabled={disagree.text.trim().length < 3}
                      onClick={() =>
                        run({ action: "disagree", id: item.id, text: disagree.text }, () => setDisagree(null))
                      }
                    >
                      {HOME.memory.save}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };
  if (query.isPending) return <RowsSkeleton label={HOME.tabs.memory} />;
  if (query.isError) return <RetryNote text={HOME.tabs.memory} onRetry={() => void query.refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      {section(
        "knows",
        HOME.memory.knows,
        HOME.memory.knowsHint,
        isOwner ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (teach.trim().length >= 3) run({ action: "teach", text: teach }, () => setTeach(""));
            }}
          >
            <input
              className="min-w-0 flex-1 rounded-12 border border-surface3 bg-surface1 px-3 py-2 text-body-2 placeholder:text-neutral3"
              placeholder={HOME.memory.teachPlaceholder}
              value={teach}
              maxLength={280}
              aria-label={HOME.memory.teach}
              onChange={(e) => setTeach(e.target.value)}
            />
            <Button
              type="submit"
              size="small"
              variant="branded"
              disabled={teach.trim().length < 3}
              loading={edit.isPending}
            >
              {HOME.memory.teach}
            </Button>
          </form>
        ) : null,
      )}
      {section("saw", HOME.memory.saw, HOME.memory.sawHint)}
      {section("learned", HOME.memory.learned, HOME.memory.learnedHint)}
      {isOwner && items.length > 0 ? (
        <Button
          emphasis="text"
          variant="critical"
          size="small"
          className="self-start"
          onClick={() => setForgetAll(true)}
        >
          {HOME.memory.forgetAll}
        </Button>
      ) : null}
      <Modal
        open={forgetAll}
        onOpenChange={setForgetAll}
        title={HOME.memory.forgetAll}
        description={HOME.memory.forgetAllConfirm}
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button emphasis="tertiary" size="medium" onClick={() => setForgetAll(false)}>
            {HOME.cancel}
          </Button>
          <Button
            variant="critical"
            size="medium"
            onClick={() => run({ action: "forget-all" }, () => setForgetAll(false))}
          >
            {HOME.memory.forgetAll}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function Rules({ agent, isOwner }: { agent: AgentView; isOwner: boolean }) {
  const budget = useBudget(agent.id, agent.accountId !== null);
  const b = budget.data;
  const limits = agent.limits;
  const params = useSearchParams();
  // A voice card's "Set {name}'s budget to $20" opens the budget modal with that amount (`?do=budget&usd=20`).
  const seedUsd = params.get("do") === "budget" ? Number(params.get("usd")) || null : null;
  const [modal, setModal] = useState<"budget" | "limits" | "revoke" | null>(() =>
    params.get("do") === "budget" && isOwner ? "budget" : null,
  );
  const rows: { label: string; value: string; who: (keyof typeof ENFORCER)[] }[] = [
    {
      label: HOME.rules.perTrade,
      value: formatUsd(b?.perTradeUsd ?? limits?.perTradeUsd ?? 0),
      who: ["contract", "gate"],
    },
    {
      label: HOME.rules.perDay,
      value: formatUsd(b?.perDayUsd ?? limits?.perDayUsd ?? 0),
      who: ["contract", "gate"],
    },
    {
      label: HOME.rules.assets,
      value: (b?.assets.length ? b.assets : (agent.inputs?.assets ?? [])).join(", "),
      who: ["contract", "gate"],
    },
    {
      label: HOME.rules.rounds,
      value: (b?.cadences.length ? b.cadences : (agent.inputs?.cadences ?? [])).join(", "),
      who: ["contract", "gate"],
    },
    {
      label: HOME.rules.expiry,
      value:
        (b?.expiresDay ?? limits?.expiresDay ?? 0) === 0
          ? HOME.rules.never
          : new Date((b?.expiresDay ?? limits?.expiresDay ?? 0) * 86_400_000).toISOString().slice(0, 10),
      who: ["contract"],
    },
    {
      label: HOME.rules.askAbove,
      value: limits?.askAboveUsd ? formatUsd(limits.askAboveUsd) : HOME.rules.off,
      who: ["gate"],
    },
    {
      label: HOME.rules.stopAfter,
      value: limits?.stopAfterLosses ? CREATE.limits.losses(limits.stopAfterLosses) : HOME.rules.off,
      who: ["gate"],
    },
    {
      label: AUTONOMY_COPY[agent.autonomy].label,
      value: AUTONOMY_COPY[agent.autonomy][isOwner ? "line" : "seen"],
      who: ["gate"],
    },
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section id="limits" className="flex scroll-mt-24 flex-col gap-3 rounded-20 border border-surface3 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-subheading-1">{HOME.rules.title}</h2>
          {isOwner && agent.evmAddress && agent.state !== "deleted" ? (
            <Button emphasis="tertiary" size="small" onClick={() => setModal("limits")}>
              {HOME.rules.change}
            </Button>
          ) : null}
        </div>
        {b && !b.live && agent.state !== "publishing" ? (
          <p className="rounded-12 bg-warning-secondary p-3 text-body-3 text-warning-ink">
            {HOME.rules.notLive}
          </p>
        ) : null}
        <dl className="flex flex-col">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-surface3 py-2.5 first:border-t-0"
            >
              <dt className="text-body-3 text-neutral2">{r.label}</dt>
              <dd className="flex flex-wrap items-center gap-2 text-body-2 text-neutral1">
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
        ) : b ? (
          <>
            <div className="flex flex-col gap-1">
              <span className="text-heading-3 tabular-nums">
                {HOME.rules.usedToday(formatUsd(b.spentTodayUsd), formatUsd(b.perDayUsd))}
              </span>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface3">
                <div
                  className="h-full rounded-full bg-accent1"
                  style={{
                    width: `${b.perDayUsd > 0 ? Math.min(100, (b.spentTodayUsd / b.perDayUsd) * 100) : 0}%`,
                  }}
                />
              </div>
              <span className="text-body-3 text-neutral2">
                {HOME.rules.allowance(formatUsd(b.allowanceUsd), isOwner)}
              </span>
            </div>
            {isOwner && agent.state !== "deleted" ? (
              <div className="flex flex-wrap gap-2">
                <Button emphasis="secondary" size="small" onClick={() => setModal("budget")}>
                  {HOME.rules.add} / {HOME.rules.lower}
                </Button>
                <Button
                  emphasis="tertiary"
                  variant="critical"
                  size="small"
                  disabled={!b.live}
                  onClick={() => setModal("revoke")}
                >
                  {HOME.rules.revoke}
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-body-3 text-neutral2">{HOME.rules.notLive}</p>
        )}
      </section>
      {isOwner && agent.state !== "deleted" ? <OwnLimits agent={agent} /> : null}
      {modal && b ? (
        <BudgetModal
          agent={agent}
          kind={modal}
          allowanceUsd={modal === "budget" && seedUsd ? seedUsd : b.allowanceUsd}
          onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}

/** The limits its gate keeps: no signature, saved for its next decision. */
function OwnLimits({ agent }: { agent: AgentView }) {
  const control = useAgentControl(agent.id, agent.net);
  const initial = {
    askAboveUsd: agent.limits?.askAboveUsd ?? null,
    stopAfterLosses: agent.limits?.stopAfterLosses ?? null,
  };
  const [value, setValue] = useState(initial);
  const changed =
    value.askAboveUsd !== initial.askAboveUsd || value.stopAfterLosses !== initial.stopAfterLosses;
  return (
    <section className="flex flex-col gap-4 rounded-20 border border-surface3 p-5 lg:col-span-2">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-subheading-1">{HOME.rules.own}</h2>
        <p className="text-body-3 text-neutral2">{HOME.rules.ownHint}</p>
      </div>
      <AgentSideLimits value={value} onChange={(patch) => setValue((v) => ({ ...v, ...patch }))} />
      <div>
        <Button
          emphasis="secondary"
          size="small"
          disabled={!changed || control.isPending}
          onClick={() =>
            control.mutate(
              { action: "agent-limits", ...value },
              { onError: toastRefusal, onSuccess: () => notify({ title: HOME.rules.saved }) },
            )
          }
        >
          {HOME.rules.save}
        </Button>
      </div>
    </section>
  );
}

/** Change the spending limit, change its limits on chain, or revoke it: each a short review signed by the owner. */
function BudgetModal({
  agent,
  kind,
  allowanceUsd,
  onClose,
}: {
  agent: AgentView;
  kind: "budget" | "limits" | "revoke";
  allowanceUsd: number;
  onClose: () => void;
}) {
  const { all } = useConnections();
  const session = useWalletConnectSession();
  const account = all.find((a) => a.accountId === agent.owner) ?? null;
  const control = useAgentControl(agent.id, agent.net);
  const flow = useMoneyAction({
    network: agent.net,
    accountId: account?.accountId ?? null,
    action: kind === "budget" ? "spending-limit" : kind === "limits" ? "agent-limits" : "agent-revoke",
  });
  const [amount, setAmount] = useState(String(Math.round(allowanceUsd * 100) / 100));
  const [perTrade, setPerTrade] = useState(String(agent.limits?.perTradeUsd ?? 1));
  const [perDay, setPerDay] = useState(String(agent.limits?.perDayUsd ?? 5));
  const title =
    kind === "budget"
      ? `${HOME.rules.add} / ${HOME.rules.lower}`
      : kind === "limits"
        ? HOME.rules.limitsTitle
        : HOME.rules.revokeTitle;
  if (!account)
    return (
      <Modal open onOpenChange={(o) => !o && onClose()} title={title}>
        <p className="text-body-3 text-neutral2">{HOME.connectOwner(agent.owner)}</p>
      </Modal>
    );
  const signer = { account, network: agent.net, native: signsNative(account, session.hederaAccounts) };
  const wallet = account.source === "test" ? null : account.wallet.name;
  const agentEvm = agent.evmAddress as `0x${string}`;
  const submit = async () => {
    if (kind === "budget") {
      const units = BigInt(Math.round(Number(amount) * UNIT));
      const end = await flow.run(
        {
          action: "spending-limit",
          network: agent.net,
          account,
          token: "USDC",
          amount: units,
          prepare: () => setSpendingLimit(signer, units),
        },
        { done: HOME.rules.budgetDone, failed: HOME.rules.failed },
      );
      voiceActionDone("budget", {
        state: end.phase === "done" ? "done" : "failed",
        result: end.phase === "done" ? HOME.rules.budgetDone : HOME.rules.failed,
      });
      if (end.phase === "done") onClose();
      return;
    }
    if (kind === "limits") {
      const end = await flow.run(
        {
          action: "agent-limits",
          network: agent.net,
          account,
          to: agent.name,
          prepare: () =>
            prepareSetPolicy(signer, agentEvm, {
              perTradeUsd: Number(perTrade),
              perDayUsd: Number(perDay),
              assets: agent.inputs?.assets ?? [],
              cadences: agent.inputs?.cadences ?? [],
              expiresDay: agent.limits?.expiresDay ?? 0,
            }),
        },
        { done: HOME.rules.limitsDone, failed: HOME.rules.failed },
      );
      if (end.phase === "done") {
        control.mutate({ action: "sync-limits" });
        onClose();
      }
      return;
    }
    const end = await flow.run(
      {
        action: "agent-revoke",
        network: agent.net,
        account,
        to: agent.name,
        prepare: () => prepareRevokePolicy(signer, agentEvm),
      },
      { done: HOME.rules.revokeDone, failed: HOME.rules.failed },
    );
    if (end.phase === "done") onClose();
  };
  const valid =
    kind === "budget"
      ? Number(amount) >= 0 && Number(amount) <= 10_000
      : kind === "limits"
        ? Number(perTrade) > 0 && Number(perDay) > 0 && Number(perTrade) <= 100 && Number(perDay) <= 1000
        : true;
  const input = "w-full rounded-12 border border-surface3 bg-surface1 px-3 py-2.5 text-body-1 tabular-nums";
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={kind === "revoke" ? HOME.rules.revokeBody : undefined}
    >
      <div className="flex flex-col gap-4">
        {kind === "budget" ? (
          <label className="flex flex-col gap-1.5 text-body-3 text-neutral2">
            {HOME.rules.newLimit}
            <input
              className={input}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            />
            <span className="text-body-4">{HOME.rules.limitShared}</span>
          </label>
        ) : null}
        {kind === "limits" ? (
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5 text-body-3 text-neutral2">
              {HOME.rules.perTrade}
              <input
                className={input}
                inputMode="decimal"
                value={perTrade}
                onChange={(e) => setPerTrade(e.target.value.replace(/[^0-9.]/g, ""))}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-body-3 text-neutral2">
              {HOME.rules.perDay}
              <input
                className={input}
                inputMode="decimal"
                value={perDay}
                onChange={(e) => setPerDay(e.target.value.replace(/[^0-9.]/g, ""))}
              />
            </label>
          </div>
        ) : null}
        <FlowStatus phase={flow.phase} wallet={wallet} onRetry={() => void submit()} />
        <Button
          variant={kind === "revoke" ? "critical" : "branded"}
          size="large"
          disabled={!valid || flow.busy}
          loading={flow.busy}
          onClick={() => void submit()}
        >
          {wallet ? HOME.rules.signIn(wallet) : HOME.rules.signTest}
        </Button>
      </div>
    </Modal>
  );
}

function Calls({ agent, held }: { agent: AgentView; held: number }) {
  const clock = useClock();
  const query = useQuery({
    queryKey: ["agent", agent.id, "calls"],
    queryFn: async () => {
      const response = await fetch(`/api/agents/${agent.id}/calls`, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()) as {
        calls: {
          id: number;
          asset: string;
          cadence: string;
          startMs: number;
          side: "up" | "down";
          stakeUsd: number;
          payoutUsd: number;
          paidUsd: number | null;
          status: string;
          enteredTx: string;
          paidTx: string | null;
          atMs: number;
        }[];
      };
    },
    refetchInterval: 20_000,
  });
  if (query.isPending) return <RowsSkeleton label={HOME.tabs.calls} />;
  if (query.isError) return <RetryNote text={HOME.tabs.calls} onRetry={() => void query.refetch()} />;
  const calls = query.data.calls;
  if (calls.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <EmptyNote
          className="self-stretch"
          title={HOME.calls.empty}
          body={held > 0 ? HOME.calls.heldBody(held) : HOME.calls.emptyBody}
        />
        {held > 0 ? (
          <Link
            href={`/agents/${agent.id}?tab=decisions`}
            scroll={false}
            className="text-body-3 text-accent1 hover:underline focus-visible:underline"
          >
            {HOME.calls.toDecisions}
          </Link>
        ) : null}
      </div>
    );
  }
  return (
    <ol className="flex flex-col">
      {calls.map((c) => {
        const result =
          c.status === "paid" || c.status === "claimable"
            ? c.payoutUsd - c.stakeUsd
            : c.status === "sold"
              ? (c.paidUsd ?? 0) - c.stakeUsd
              : c.status === "lost"
                ? -c.stakeUsd
                : null;
        return (
          <li
            key={c.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-surface3 py-3 first:border-t-0"
          >
            <span className="text-body-2 text-neutral1">
              {c.side === "up" ? "Up" : "Down"} · {c.asset} {c.cadence}
            </span>
            <span className="text-body-3 text-neutral2 tabular-nums">{clock.clock(c.startMs, false)}</span>
            <span className="text-body-3 text-neutral2 tabular-nums">{formatUsd(c.stakeUsd)}</span>
            <span
              className={cn(
                "text-body-3 tabular-nums",
                result === null ? "text-neutral2" : result >= 0 ? "text-success" : "text-critical",
              )}
            >
              {result === null ? (HOME.callStatus[c.status] ?? c.status) : signedUsd(result)}
            </span>
            <span className="ml-auto flex gap-3 text-body-4">
              <HashscanLink href={hashscanTx(agent.net, c.enteredTx)}>{HOME.callEntered}</HashscanLink>
              {c.paidTx ? (
                <HashscanLink href={hashscanTx(agent.net, c.paidTx)}>{HOME.callPaid}</HashscanLink>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Identity({ agent }: { agent: AgentView }) {
  const rows: { label: string; value: ReactNode }[] = [
    {
      label: HOME.identity.account,
      value: agent.accountId ? (
        <HashscanLink href={hashscanAccount(agent.net, agent.accountId)} className="font-mono">
          {agent.accountId}
        </HashscanLink>
      ) : null,
    },
    {
      label: HOME.identity.key,
      value: agent.accountId
        ? agent.ownerKeyInThreshold
          ? HOME.identity.keyThreshold
          : HOME.identity.keyAgent
        : null,
    },
    { label: HOME.identity.topic, value: topicLink(agent, agent.decisionTopicId) },
    { label: HOME.identity.picture, value: topicLink(agent, agent.pictureTopicId) },
    { label: HOME.identity.profile, value: topicLink(agent, agent.profileTopicId) },
    {
      label: HOME.identity.uaid,
      value: agent.uaid ? <span className="break-all font-mono text-body-4">{agent.uaid}</span> : null,
    },
    {
      label: HOME.identity.erc8004,
      value: !ERC8004_IDENTITY[agent.net] ? (
        HOME.identity.erc8004Mainnet
      ) : agent.erc8004Id ? (
        <span className="flex flex-wrap gap-3">
          <span className="tabular-nums">#{agent.erc8004Id}</span>
          <a
            href={`/api/agents/${agent.id}/erc8004`}
            target="_blank"
            rel="noreferrer"
            className="text-accent1-ink hover:underline"
          >
            {HOME.identity.erc8004File}
          </a>
        </span>
      ) : null,
    },
  ];
  return (
    <dl className="flex flex-col rounded-20 border border-surface3 px-5 py-2">
      {rows.map((r) => (
        <div
          key={r.label}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-surface3 py-3 first:border-t-0"
        >
          <dt className="text-body-3 text-neutral2">{r.label}</dt>
          <dd className="min-w-0 text-body-2 text-neutral1">
            {r.value ?? <span className="text-neutral3">{HOME.identity.pending}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function topicLink(agent: AgentView, topic: string | null) {
  return topic ? (
    <HashscanLink href={hashscanTopic(agent.net, topic)} className="font-mono">
      {topic}
    </HashscanLink>
  ) : null;
}

function DeleteModal({ agent, onClose }: { agent: AgentView; onClose: () => void }) {
  const router = useRouter();
  const { all } = useConnections();
  const session = useWalletConnectSession();
  const account = all.find((a) => a.accountId === agent.owner) ?? null;
  const budget = useBudget(agent.id, agent.accountId !== null);
  const flow = useMoneyAction({
    network: agent.net,
    accountId: account?.accountId ?? null,
    action: "agent-revoke",
  });
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const live = budget.data?.live === true;
  const revoke = async () => {
    if (!account || !agent.evmAddress) return;
    const signer = { account, network: agent.net, native: signsNative(account, session.hederaAccounts) };
    await flow.run(
      {
        action: "agent-revoke",
        network: agent.net,
        account,
        to: agent.name,
        prepare: () => prepareRevokePolicy(signer, agent.evmAddress as `0x${string}`),
      },
      { done: HOME.rules.revokeDone, failed: HOME.rules.failed },
    );
    void budget.refetch();
  };
  const confirm = async () => {
    setError(null);
    setSending(true);
    try {
      await deleteAgent(agent.id, typed);
      notify({ title: HOME.deleteModal.done(agent.name) });
      voiceActionDone("delete", { result: HOME.deleteModal.done(agent.name) });
      onClose();
      router.refresh();
    } catch (e) {
      setError(e instanceof AgentRefusal ? (HOME.refused[e.code] ?? e.code) : HOME.deleteModal.failed);
    } finally {
      setSending(false);
    }
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={HOME.deleteModal.title(agent.name)}>
      <div className="flex flex-col gap-4">
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-body-3 text-neutral1">
          {HOME.deleteModal.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <p className="text-body-3 text-neutral2">{HOME.deleteModal.kept}</p>
        {live && account ? (
          <div className="flex flex-col gap-2">
            <FlowStatus phase={flow.phase} wallet={account.source === "test" ? null : account.wallet.name} />
            <Button emphasis="secondary" size="medium" loading={flow.busy} onClick={() => void revoke()}>
              {HOME.deleteModal.revokeFirst}
            </Button>
          </div>
        ) : null}
        <label className="flex flex-col gap-1.5 text-body-3 text-neutral2">
          {HOME.deleteModal.type(agent.name)}
          <input
            className="rounded-12 border border-surface3 bg-surface1 px-3 py-2.5 text-body-1"
            value={typed}
            autoComplete="off"
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        {error ? (
          <p role="alert" className="text-body-3 text-critical">
            {error}
          </p>
        ) : null}
        <Button
          variant="critical"
          size="large"
          disabled={typed.trim() !== agent.name || sending}
          loading={sending}
          onClick={() => void confirm()}
        >
          {HOME.deleteModal.confirm}
        </Button>
      </div>
    </Modal>
  );
}

export { DECISION };
