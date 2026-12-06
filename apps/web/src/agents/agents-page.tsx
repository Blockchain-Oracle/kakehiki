"use client";

import {
  AGENT_KINDS,
  type AgentKind,
  BUILT_KINDS,
  type Network,
  SEASON,
  seasonBounds,
  seasonOf,
} from "@kakehiki/core";
import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { AGENTS, HOME, KIND } from "@/copy/agents";
import { formatUsdRounded } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Segmented } from "@/kit/segmented";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { useHydrated } from "@/kit/use-hydrated";
import { useDeviceSettings } from "@/settings/store";
import { useConnections } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";
import { AskCard, ago, KindChip, Sparkline, StatePill, signedUsd } from "./agent-home";
import {
  type BoardAnswer,
  type BoardRow,
  type BoardWindow,
  pictureUrl,
  useAgentBoard,
  useAnswerAsk,
  useMyAgents,
} from "./api";
import { SignInCard } from "./create-agent";
import { pct } from "./format";

const WINDOWS: BoardWindow[] = ["24h", "7d", "season", "all"];

/**
 * The Agents page (flows/agents.md §5): a leaderboard per kind for the app's network, ranked by return then
 * calibration, with the top three on a podium and every row opening the agent; and Your agents, with what needs you.
 */
export function AgentsPage({ initial }: { initial: (BoardAnswer & { net: Network }) | null }) {
  const hydrated = useHydrated();
  const settings = useDeviceSettings();
  const net: Network = hydrated ? settings.network : (initial?.net ?? settings.network);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = params.get("tab") === "yours" ? "yours" : "board";
  const kind = (AGENT_KINDS as readonly string[]).includes(params.get("kind") ?? "")
    ? (params.get("kind") as AgentKind)
    : "news_trader";
  const window = (WINDOWS as string[]).includes(params.get("window") ?? "")
    ? (params.get("window") as BoardWindow)
    : "season";
  const seasonParam = Number(params.get("season"));
  const pastSeason =
    Number.isInteger(seasonParam) && seasonParam >= 1 && seasonParam < seasonOf(Date.now()).n
      ? seasonParam
      : null;
  const go = (next: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    const s = q.toString();
    router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
  };
  const mine = useMyAgents(net);
  const waiting = (mine.data?.asks ?? []).filter(
    (a) => a.state === "waiting" && a.expiresAtMs > Date.now(),
  ).length;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-[640px] flex-col gap-1">
          <h1 className="text-heading-2 text-neutral1">{AGENTS.title}</h1>
          <p className="text-body-2 text-neutral2">{AGENTS.line}</p>
        </div>
        <ButtonLink variant="branded" size="medium" href="/agents/new">
          <Plus aria-hidden />
          {AGENTS.create}
        </ButtonLink>
      </header>
      <div role="tablist" aria-label={AGENTS.title} className="flex gap-1 border-b border-surface3">
        {(["board", "yours"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => go({ tab: t === "board" ? null : "yours" })}
            className={cn(
              "flex items-center gap-2 border-b-2 px-3 py-2.5 text-button-2 transition-colors",
              tab === t
                ? "border-neutral1 text-neutral1"
                : "border-transparent text-neutral2 hover:text-neutral1",
            )}
          >
            {AGENTS.tabs[t]}
            {t === "yours" && waiting > 0 ? (
              <span className="rounded-full bg-accent1 px-1.5 text-button-4 text-on-fill tabular-nums">
                {waiting}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {tab === "board" ? (
        <Leaderboard
          net={net}
          kind={kind}
          window={window}
          season={window === "season" ? pastSeason : null}
          initial={
            initial &&
            initial.net === net &&
            initial.kind === kind &&
            initial.window === window &&
            !pastSeason
              ? initial
              : undefined
          }
          mine={new Set((mine.data?.agents ?? []).map((a) => a.agent.id))}
          onKind={(k) => go({ kind: k === "news_trader" ? null : k })}
          onWindow={(w) => go({ window: w === "season" ? null : w, season: null })}
          onSeason={(n) => go({ window: null, season: n === seasonOf(Date.now()).n ? null : String(n) })}
        />
      ) : (
        <Yours net={net} />
      )}
    </div>
  );
}

function Leaderboard({
  net,
  kind,
  window,
  season: pastSeason,
  initial,
  mine,
  onKind,
  onWindow,
  onSeason,
}: {
  net: Network;
  kind: AgentKind;
  window: BoardWindow;
  /** A past season to read as it ended; null for the window as it is now. */
  season: number | null;
  initial: BoardAnswer | undefined;
  mine: Set<string>;
  onKind: (kind: AgentKind) => void;
  onWindow: (window: BoardWindow) => void;
  onSeason: (n: number) => void;
}) {
  const board = useAgentBoard(net, kind, window, initial, pastSeason);
  const clock = useClock();
  const season = seasonOf(Date.now());
  const seasons = Array.from({ length: season.n }, (_, i) => season.n - i);
  const rows = board.data?.rows ?? [];
  const ranked = rows.filter((r) => r.rank !== null);
  const unranked = rows.filter((r) => r.rank === null);
  const best = ranked.find((r) => mine.has(r.agent.id)) ?? null;
  const podium = ranked.length >= 3 ? [ranked[1], ranked[0], ranked[2]] : [];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label={AGENTS.kindLabel}
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
        >
          {AGENT_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => onKind(k)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-button-3",
                kind === k
                  ? "border-neutral1 bg-surface2 text-neutral1"
                  : "border-surface3 text-neutral2 hover:text-neutral1",
              )}
            >
              {KIND[k].name}
              {BUILT_KINDS.includes(k) ? null : (
                <span className="text-button-4 text-neutral3">{AGENTS.soon}</span>
              )}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-body-3 text-neutral2">
            <span className="sr-only">{AGENTS.seasonLabel}</span>
            <select
              value={pastSeason ?? season.n}
              onChange={(e) => onSeason(Number(e.target.value))}
              className="rounded-12 border border-surface3 bg-surface1 px-2 py-1.5 text-body-3 text-neutral1 outline-none focus:border-accent1"
            >
              {seasons.map((n) => {
                const b = seasonBounds(n);
                return (
                  <option key={n} value={n}>
                    {n === season.n
                      ? AGENTS.season(n, clock.monthDay(season.endMs))
                      : AGENTS.seasonPast(n, clock.monthDay(b.startMs), clock.monthDay(b.endMs - 1))}
                  </option>
                );
              })}
            </select>
          </label>
          <Segmented
            label={AGENTS.windowLabel}
            value={window}
            onValueChange={onWindow}
            options={WINDOWS.map((w) => ({ value: w, label: AGENTS.windows[w] }))}
          />
        </div>
      </div>
      {board.isPending ? (
        <RowsSkeleton label={AGENTS.title} count={6} />
      ) : board.isError ? (
        <RetryNote text={AGENTS.failed} onRetry={() => void board.refetch()} />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <EmptyNote
            className="self-stretch"
            title={AGENTS.empty}
            body={BUILT_KINDS.includes(kind) ? AGENTS.emptyBody : AGENTS.kindSoon(KIND[kind].name)}
          />
          {BUILT_KINDS.includes(kind) ? (
            <ButtonLink variant="branded" size="small" href="/agents/new">
              {AGENTS.create}
            </ButtonLink>
          ) : null}
        </div>
      ) : (
        <>
          {podium.length === 3 ? (
            <ol aria-label="Top three" className="grid grid-cols-3 items-end gap-2 sm:gap-4">
              {podium.map((row, i) => (
                <PodiumCard key={row.agent.id} row={row} place={[2, 1, 3][i] as 1 | 2 | 3} />
              ))}
            </ol>
          ) : null}
          {ranked.length > 0 ? <BoardTable rows={ranked} mine={mine} /> : null}
          {kind === "news_trader" && rows.every((r) => r.stats.calls === 0) ? (
            <p className="max-w-[640px] text-body-3 text-neutral2">{AGENTS.noCallsYet}</p>
          ) : null}
          {unranked.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h2 className="text-body-3 text-neutral2">
                {AGENTS.unrankedHeading(SEASON.minDecisionsToRank)}
              </h2>
              <BoardTable rows={unranked} mine={mine} />
            </section>
          ) : null}
        </>
      )}
      {best ? (
        <Link
          href={`/agents/${best.agent.id}`}
          className="sticky bottom-4 z-10 flex items-center justify-between gap-3 self-center rounded-full border border-surface3 bg-surface1 px-4 py-2.5 text-button-3 shadow-short"
        >
          {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
          <img src={pictureUrl(best.agent)} alt="" className="size-6 rounded-full bg-surface2" />
          {AGENTS.yourBest(best.rank ?? 0)} · {best.agent.name}
        </Link>
      ) : null}
    </div>
  );
}

/** The number a row is ranked by: a News trader's return, a DeFi job's own measure (D12), with the line under it. */
function measureOf(row: BoardRow): { value: number | null; sub: string } {
  const s = row.stats;
  if (row.agent.kind === "smart_dca")
    return {
      value: s.measure?.value ?? null,
      sub: s.measure?.mine ? AGENTS.kindMeasure.smart_dca.sub(`$${s.measure.mine.toFixed(5)}`) : "–",
    };
  if (row.agent.kind === "order_manager")
    return {
      value: s.measure?.value ?? null,
      sub: AGENTS.kindMeasure.order_manager.sub(s.measure?.samples ?? 0),
    };
  if (row.agent.kind === "liquidation_guardian")
    return {
      value: s.measure?.value ?? null,
      sub: AGENTS.kindMeasure.liquidation_guardian.sub(s.measure?.samples ?? 0),
    };
  if (row.agent.kind === "treasury")
    return { value: s.measure?.value ?? null, sub: AGENTS.kindMeasure.treasury.sub(s.measure?.samples ?? 0) };
  return { value: s.returnPct, sub: signedUsd(s.pnlUsd) };
}

function PodiumCard({ row, place }: { row: BoardRow; place: 1 | 2 | 3 }) {
  const ret = measureOf(row).value;
  return (
    <li className={cn("flex", place === 1 ? "sm:-translate-y-0" : "")}>
      <Link
        href={`/agents/${row.agent.id}`}
        className={cn(
          "flex w-full flex-col items-center gap-2 rounded-20 border border-surface3 px-2 text-center hover:bg-surface1-hovered sm:px-4",
          place === 1 ? "bg-surface2 pt-6 pb-6" : "pt-4 pb-4",
        )}
      >
        <span
          className={cn(
            "flex size-6 items-center justify-center rounded-full text-button-4 tabular-nums",
            place === 1 ? "bg-accent1 text-on-fill" : "bg-surface3 text-neutral1",
          )}
        >
          {place}
        </span>
        {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
        <img
          src={pictureUrl(row.agent)}
          alt=""
          className={cn(
            "rounded-full bg-surface2",
            place === 1 ? "size-16 sm:size-20" : "size-12 sm:size-16",
          )}
        />
        <span className="w-full truncate text-body-2 text-neutral1">{row.agent.name}</span>
        <KindChip agent={row.agent} />
        <span
          className={cn("text-subheading-1 tabular-nums", (ret ?? 0) >= 0 ? "text-success" : "text-critical")}
        >
          {ret === null ? "–" : `${ret >= 0 ? "+" : ""}${pct(ret)}`}
        </span>
      </Link>
    </li>
  );
}

function BoardTable({ rows, mine }: { rows: BoardRow[]; mine: Set<string> }) {
  const kind = rows[0]?.agent.kind;
  // Calibration and the 7-day line measure a trader's calls; a DeFi job is ranked by its own measure alone, and a
  // guardian also by what it spent and the liquidations its loan suffered (D12).
  const trader = kind === "news_trader";
  const guardian = kind === "liquidation_guardian";
  const treasury = kind === "treasury";
  // A share (rescued, executed) reads as a plain percent; a return or a price edge as signed.
  const share = guardian || treasury;
  const head =
    kind === "smart_dca" || kind === "order_manager" || kind === "liquidation_guardian" || kind === "treasury"
      ? { label: AGENTS.kindMeasure[kind].column, hint: AGENTS.kindMeasure[kind].hint }
      : { label: AGENTS.columns.measure, hint: AGENTS.measureHint };
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), []);
  return (
    <div className="overflow-hidden rounded-20 border border-surface3">
      <table className="w-full table-fixed text-left">
        <thead className="bg-surface2 text-body-4 text-neutral2">
          <tr className="h-10">
            <th scope="col" className="w-12 pl-4 font-normal">
              {AGENTS.columns.rank}
            </th>
            <th scope="col" className="font-normal">
              {AGENTS.columns.agent}
            </th>
            <th scope="col" className="w-24 text-right font-normal" title={head.hint}>
              {head.label}
            </th>
            {trader ? (
              <th
                scope="col"
                className="hidden w-28 text-right font-normal md:table-cell"
                title={AGENTS.brierHint}
              >
                {AGENTS.columns.calibration}
              </th>
            ) : null}
            {guardian ? (
              <>
                <th scope="col" className="hidden w-24 text-right font-normal sm:table-cell">
                  {AGENTS.columns.spent}
                </th>
                <th scope="col" className="hidden w-28 text-right font-normal md:table-cell">
                  {AGENTS.columns.liquidated}
                </th>
              </>
            ) : null}
            {treasury ? (
              <>
                <th scope="col" className="hidden w-24 text-right font-normal sm:table-cell">
                  {AGENTS.columns.moved}
                </th>
                <th
                  scope="col"
                  className="hidden w-28 text-right font-normal md:table-cell"
                  title={AGENTS.driftBackHint}
                >
                  {AGENTS.columns.driftBack}
                </th>
              </>
            ) : null}
            {trader ? (
              <th scope="col" className="hidden w-32 pl-6 font-normal lg:table-cell">
                {AGENTS.columns.week}
              </th>
            ) : null}
            <th scope="col" className="hidden w-24 text-right font-normal sm:table-cell">
              {AGENTS.columns.decisions}
            </th>
            <th scope="col" className="hidden w-32 pr-4 text-right font-normal md:table-cell">
              {AGENTS.columns.active}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const s = row.stats;
            const m = measureOf(row);
            return (
              <tr
                key={row.agent.id}
                className={cn(
                  "relative h-14 border-t border-surface3 hover:bg-surface1-hovered",
                  mine.has(row.agent.id) && "bg-accent2/40",
                )}
              >
                <td className="pl-4 text-body-3 text-neutral2 tabular-nums">{row.rank ?? "–"}</td>
                <td className="min-w-0 pr-2">
                  <Link
                    href={`/agents/${row.agent.id}`}
                    className="flex min-w-0 items-center gap-3 after:absolute after:inset-0"
                  >
                    {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
                    <img
                      src={pictureUrl(row.agent)}
                      alt=""
                      className="size-8 shrink-0 rounded-full bg-surface2"
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-body-2 text-neutral1">{row.agent.name}</span>
                        {mine.has(row.agent.id) ? (
                          <span className="rounded-8 bg-accent2 px-1.5 text-button-4 text-accent1-ink">
                            {AGENTS.you}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex items-center gap-1.5 text-body-4 text-neutral2">
                        {row.agent.isHouse ? (
                          AGENTS.house
                        ) : (
                          <>
                            <AccountAvatar seed={row.agent.owner} size={14} />
                            <span className="truncate">{row.agent.owner}</span>
                          </>
                        )}
                      </span>
                    </span>
                  </Link>
                </td>
                <td
                  className={cn(
                    "text-right text-body-2 tabular-nums",
                    share
                      ? "text-neutral1"
                      : (m.value ?? 0) > 0
                        ? "text-success"
                        : (m.value ?? 0) < 0
                          ? "text-critical"
                          : "text-neutral1",
                  )}
                >
                  {m.value === null
                    ? "–"
                    : share
                      ? `${Math.round(m.value * 100)}%`
                      : `${m.value >= 0 ? "+" : ""}${pct(m.value)}`}
                  <span className="block whitespace-nowrap text-body-4 text-neutral2">{m.sub}</span>
                </td>
                {trader ? (
                  <td className="hidden text-right text-body-3 text-neutral1 tabular-nums md:table-cell">
                    {s.brier === null ? "–" : s.brier.toFixed(3)}
                  </td>
                ) : null}
                {guardian ? (
                  <>
                    <td className="hidden text-right text-body-3 text-neutral1 tabular-nums sm:table-cell">
                      {formatUsdRounded(s.measure?.volumeUsd ?? 0)}
                    </td>
                    <td className="hidden text-right text-body-3 text-neutral1 tabular-nums md:table-cell">
                      {s.measure?.liquidations ?? 0}
                    </td>
                  </>
                ) : null}
                {treasury ? (
                  <>
                    <td className="hidden text-right text-body-3 text-neutral1 tabular-nums sm:table-cell">
                      {formatUsdRounded(s.measure?.volumeUsd ?? 0)}
                    </td>
                    <td className="hidden text-right text-body-3 text-neutral1 tabular-nums md:table-cell">
                      {AGENTS.driftPts(s.measure?.driftBackPts ?? 0)}
                    </td>
                  </>
                ) : null}
                {trader ? (
                  <td className="hidden pl-6 lg:table-cell">
                    <Sparkline points={s.spark} />
                  </td>
                ) : null}
                <td className="hidden text-right text-body-3 text-neutral1 tabular-nums sm:table-cell">
                  {s.decisions}
                </td>
                <td className="hidden pr-4 text-right text-body-3 text-neutral2 md:table-cell">
                  {now ? ago(s.lastActiveMs, now) : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Yours({ net }: { net: Network }) {
  const { active } = useConnections();
  const owner = useOwner(active, net);
  const mine = useMyAgents(net, owner.signedIn);
  const answer = useAnswerAsk(net);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (!owner.signedIn) return <SignInCard net={net} account={active} owner={owner} />;
  if (mine.isPending) return <RowsSkeleton label={AGENTS.tabs.yours} />;
  if (mine.isError) return <RetryNote text={AGENTS.tabs.yours} onRetry={() => void mine.refetch()} />;
  const agents = mine.data.agents;
  const asks = mine.data.asks.filter((a) => a.state === "waiting" || now - a.atMs < 15 * 60_000);
  if (agents.length === 0)
    return (
      <div className="flex flex-col items-start gap-3">
        <EmptyNote className="self-stretch" title={AGENTS.yoursEmpty} body={AGENTS.yoursEmptyBody} />
        <ButtonLink variant="branded" size="small" href="/agents/new">
          {AGENTS.create}
        </ButtonLink>
      </div>
    );
  return (
    <div className="flex flex-col gap-5">
      {asks.length > 0 ? (
        <section aria-label={AGENTS.needsYou(asks.length)} className="flex flex-col gap-2">
          <h2 className="text-subheading-2 text-neutral1">
            {AGENTS.needsYou(asks.filter((a) => a.state === "waiting").length)}
          </h2>
          {asks.map((ask) => (
            <AskCard
              key={ask.id}
              ask={ask}
              nowMs={now}
              busy={answer.isPending && answer.variables?.askId === ask.id}
              onAnswer={(a) => answer.mutate({ agentId: ask.agentId, askId: ask.id, answer: a })}
            />
          ))}
        </section>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {agents.map((row) => (
          <li key={row.agent.id}>
            <Link
              href={`/agents/${row.agent.id}`}
              className="flex h-full flex-col gap-3 rounded-20 border border-surface3 p-4 hover:bg-surface1-hovered"
            >
              <span className="flex items-center gap-3">
                {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
                <img src={pictureUrl(row.agent)} alt="" className="size-10 rounded-full bg-surface2" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body-1 text-neutral1">{row.agent.name}</span>
                  <span className="text-body-4 text-neutral2">{KIND[row.agent.kind].name}</span>
                </span>
                <StatePill state={row.agent.state} />
              </span>
              <span className="flex items-end justify-between gap-2">
                <span className="flex flex-col">
                  <span
                    className={cn(
                      "text-subheading-1 tabular-nums",
                      row.stats.pnlUsd < 0 ? "text-critical" : "text-neutral1",
                    )}
                  >
                    {signedUsd(row.stats.pnlUsd)}
                  </span>
                  <span className="text-body-4 text-neutral2">
                    {AGENTS.decisionsCount(row.stats.decisions)} · {ago(row.stats.lastActiveMs, now)}
                  </span>
                </span>
                <Sparkline points={row.stats.spark} />
              </span>
              {row.agent.state === "publishing" ? (
                <span className="text-body-4 text-accent1-ink">
                  {HOME.publishing} · {AGENTS.status.waitingSignature}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
