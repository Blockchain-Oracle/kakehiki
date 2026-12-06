"use client";

import type { Network } from "@kakehiki/core";
import type { FinishedRound } from "@kakehiki/db";
import type { TopicDecision } from "@kakehiki/hedera";
import type { UseQueryResult } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { sentence } from "@/agents/format";
import { useClock } from "@/clock/use-clock";
import { HOUSE, MARKETS } from "@/copy/web";
import { Button } from "@/kit/button";
import { CheckFigures } from "@/kit/check-figures";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { useTabFromUrl } from "@/kit/use-arrival";
import { AssetLogo } from "@/markets/asset-logo";
import { seriesHref } from "@/markets/model";
import { ProofSheet } from "@/markets/proof-sheet";
import type { HouseAgent, HouseAnswer } from "@/server/house";
import { hashscanAt, hashscanTopic, hashscanTx } from "@/wallet/sign";
import { Books } from "./books";
import { dollars, formatSignedUsd, signedTone } from "./model";
import { useOlderDecisions, useSettlements } from "./use-house";

type Tab = "books" | "settlements" | "decisions";
const TABS: readonly Tab[] = ["books", "settlements", "decisions"];

/** The House's records under its chart: its books by day, the rounds it settled, and its agent's decisions. */
export function HouseRecords({
  net,
  agent,
  agentState,
  className,
}: {
  net: Network;
  agent: HouseAgent | null;
  agentState: UseQueryResult<HouseAnswer>;
  className?: string;
}) {
  const [tab, setTab] = useState<Tab>("books");
  useTabFromUrl(TABS, setTab);
  return (
    <section
      id="house-records"
      aria-label={HOUSE.tabsLabel}
      className={cn("flex scroll-mt-24 flex-col gap-4", className)}
    >
      <div role="tablist" aria-label={HOUSE.tabsLabel} className="flex gap-6 border-b border-surface3">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`house-tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`house-panel-${t}`}
            onClick={() => setTab(t)}
            className={cn(
              "-mb-px border-b-2 pb-2 text-subheading-2 outline-none focus-visible:text-neutral1",
              tab === t
                ? "border-neutral1 text-neutral1"
                : "border-transparent text-neutral2 hover:text-neutral1",
            )}
          >
            {HOUSE.tabs[t]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`house-panel-${tab}`} aria-labelledby={`house-tab-${tab}`}>
        {tab === "books" ? (
          <Books net={net} />
        ) : tab === "settlements" ? (
          <Settlements net={net} />
        ) : (
          <Decisions net={net} agent={agent} state={agentState} />
        )}
      </div>
    </section>
  );
}

const RESULT: Record<"up" | "down" | "refunded", { text: string; tone: string }> = {
  up: { text: HOUSE.settlements.up, tone: "bg-up-secondary text-up" },
  down: { text: HOUSE.settlements.down, tone: "bg-down-secondary text-down" },
  refunded: { text: HOUSE.settlements.refunded, tone: "bg-surface3 text-neutral2" },
};

const resultOf = (r: FinishedRound) => (r.status === "voided" ? "refunded" : r.upWon ? "up" : "down");

/** "ETH 5 min 18:15–18:20", a link to its series, where its past rounds and proofs are. */
function RoundName({ round, logo }: { round: FinishedRound; logo?: string }) {
  const clock = useClock();
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      {logo ? <AssetLogo asset={round.asset} className={logo} /> : null}
      <Link
        href={seriesHref(round.asset, round.cadence)}
        prefetch={false}
        className="text-neutral1 underline-offset-2 hover:text-accent1-ink hover:underline"
      >
        {round.asset} {MARKETS.cadence[round.cadence]}{" "}
        <span className="text-neutral2">{clock.window(round.startMs, round.endMs)}</span>
      </Link>
    </span>
  );
}

function SettlementsHead({ zone }: { zone: string }) {
  return (
    <thead className="text-body-4 whitespace-nowrap text-neutral2">
      <tr>
        <th className="py-2 pr-3 font-normal">{HOUSE.settlements.round}</th>
        <th className="py-2 pr-3 text-right font-normal">{HOUSE.settlements.calls}</th>
        <th className="py-2 pr-3 font-normal">{HOUSE.settlements.result}</th>
        <th className="py-2 pr-3 text-right font-normal">{HOUSE.settlements.forHouse}</th>
        <th className="py-2 pr-3 font-normal">{`${HOUSE.settlements.settled} · ${zone}`}</th>
        <th className="py-2 text-right font-normal">
          <span className="sr-only">{HOUSE.settlements.proof}</span>
        </th>
      </tr>
    </thead>
  );
}

/**
 * Decisions while the House read is on its way, shaped like theirs: what it did with its outcome chip and the time, the
 * reason under it, then the record's link.
 */
function DecisionsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-busy className="flex flex-col">
      <span className="sr-only">{HOUSE.decisions.loading}</span>
      {Array.from({ length: count }, (_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders, never reordered
          key={i}
          className="flex flex-col gap-2.5 border-t border-surface3 py-3.5 first:border-t-0"
        >
          <span className="flex items-center gap-2">
            <span className="h-4 w-36 animate-pulse rounded-8 bg-skeleton" />
            <span className="h-4 w-12 animate-pulse rounded-8 bg-skeleton" />
            <span className="ml-auto h-3 w-10 animate-pulse rounded-8 bg-skeleton" />
          </span>
          <span className="h-3.5 w-full max-w-md animate-pulse rounded-8 bg-skeleton" />
          <span className="h-3 w-28 animate-pulse rounded-8 bg-skeleton" />
        </div>
      ))}
    </div>
  );
}

/** Rounds the House settled with calls on them, with what each left it and its proof; 20 a page. */
function Settlements({ net }: { net: Network }) {
  const clock = useClock();
  const query = useSettlements(net);
  const [proof, setProof] = useState<FinishedRound | null>(null);
  const rounds = query.data?.pages.flatMap((p) => p.rounds) ?? [];
  // The table's header shows while its rows load, so nothing moves when they land.
  if (query.isPending)
    return (
      <div className="flex flex-col gap-3">
        <table className="hidden w-full text-left text-body-3 lg:table">
          <SettlementsHead zone={clock.zoneName} />
        </table>
        <RowsSkeleton label={HOUSE.settlements.loading} />
      </div>
    );
  if (query.isError && rounds.length === 0)
    return <RetryNote text={HOUSE.settlements.failed} onRetry={() => void query.refetch()} />;
  if (rounds.length === 0)
    return <EmptyNote title={HOUSE.settlements.empty} body={HOUSE.settlements.emptyBody} />;
  return (
    <div className="flex flex-col gap-3">
      <table className="hidden w-full text-left text-body-3 tabular-nums lg:table">
        <SettlementsHead zone={clock.zoneName} />
        <tbody>
          {rounds.map((r) => {
            const result = RESULT[resultOf(r)];
            const forHouse = r.houseResult === null ? null : dollars(r.houseResult);
            return (
              <tr
                key={`${r.asset}-${r.cadence}-${r.startMs}`}
                className="border-t border-surface3 whitespace-nowrap"
              >
                <td className="py-2.5 pr-3">
                  <RoundName round={r} logo="size-5" />
                </td>
                <td className="py-2.5 pr-3 text-right text-neutral1">{r.positionCount}</td>
                <td className="py-2.5 pr-3">
                  <span className={cn("rounded-8 px-2 py-0.5 text-button-4", result.tone)}>
                    {result.text}
                  </span>
                </td>
                <td
                  className={cn(
                    "py-2.5 pr-3 text-right",
                    forHouse === null ? "text-neutral2" : signedTone(forHouse),
                  )}
                >
                  {forHouse === null ? "–" : formatSignedUsd(forHouse)}
                </td>
                <td className="py-2.5 pr-3">
                  {r.finishedTx ? (
                    <HashscanLink href={hashscanTx(net, r.finishedTx)} quiet>
                      {r.finishedAtMs ? clock.clock(r.finishedAtMs) : HOUSE.settlements.settled}
                    </HashscanLink>
                  ) : (
                    <span className="text-neutral2">–</span>
                  )}
                </td>
                <td className="py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => setProof(r)}
                    aria-label={HOUSE.settlements.proofFor(
                      `${r.asset} ${MARKETS.cadence[r.cadence]} ${clock.window(r.startMs, r.endMs)}`,
                    )}
                    className="text-button-3 text-accent1-ink hover:underline"
                  >
                    {HOUSE.settlements.proof}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <ul className="flex flex-col lg:hidden">
        {rounds.map((r) => {
          const result = RESULT[resultOf(r)];
          const forHouse = r.houseResult === null ? null : dollars(r.houseResult);
          return (
            <li
              key={`${r.asset}-${r.cadence}-${r.startMs}`}
              className="flex items-center gap-3 border-t border-surface3 py-3 first:border-t-0"
            >
              <AssetLogo asset={r.asset} className="size-7" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 text-body-3 tabular-nums">
                  <RoundName round={r} />
                  <span className={cn("rounded-8 px-1.5 py-0.5 text-button-4", result.tone)}>
                    {result.text}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-x-3 text-body-4 text-neutral2 tabular-nums">
                  {HOUSE.exposure.calls(r.positionCount)}
                  <span className={forHouse === null ? "" : signedTone(forHouse)}>
                    {forHouse === null ? "–" : formatSignedUsd(forHouse)}
                  </span>
                  {r.finishedTx ? (
                    <HashscanLink href={hashscanTx(net, r.finishedTx)} quiet>
                      {r.finishedAtMs ? clock.clock(r.finishedAtMs) : HOUSE.settlements.settled}
                    </HashscanLink>
                  ) : null}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setProof(r)}
                aria-label={HOUSE.settlements.proofFor(
                  `${r.asset} ${MARKETS.cadence[r.cadence]} ${clock.window(r.startMs, r.endMs)}`,
                )}
                className="min-h-10 shrink-0 px-2 text-button-3 text-accent1-ink"
              >
                {HOUSE.settlements.proof}
              </button>
            </li>
          );
        })}
      </ul>

      {query.hasNextPage ? (
        <Button
          emphasis="tertiary"
          size="small"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
          className="self-center"
        >
          {HOUSE.settlements.more}
        </Button>
      ) : null}

      <ProofSheet
        net={net}
        asset={proof?.asset ?? "BTC"}
        cadence={proof?.cadence ?? "5m"}
        round={proof ? { startMs: proof.startMs, endMs: proof.endMs, open: null, close: null } : null}
        onClose={() => setProof(null)}
      />
    </div>
  );
}

const OUTCOME_TONE: Record<TopicDecision["outcome"], string> = {
  act: "bg-surface3 text-neutral1",
  hold: "bg-surface3 text-neutral2",
  blocked: "bg-warning-secondary text-warning-ink",
  asked: "bg-accent2 text-accent1-ink",
};

/**
 * What a decision set out to do, in words: "Volatility · ETH", "Hold new risk", "Refill its HBAR"; the chip beside it
 * says whether it acted, held, was blocked or asked.
 */
function actionLabel(d: TopicDecision): string {
  const label =
    HOUSE.decisions.intents[d.action] ?? HOUSE.decisions.actions[d.action] ?? d.action.replaceAll("_", " ");
  const scoped = d.market && d.market !== "vault" && d.action.startsWith("set_");
  return scoped ? `${label} · ${d.market}` : label;
}

/** The House agent's decisions from its own topic, newest first, each with its checks, its record and what it did. */
function Decisions({
  net,
  agent,
  state,
}: {
  net: Network;
  agent: HouseAgent | null;
  state: UseQueryResult<HouseAnswer>;
}) {
  // Show more keeps the list it was pressed on: the older pages start under its oldest decision, and the newest page,
  // read again every minute, joins on top without a gap.
  const [frozen, setFrozen] = useState<{ head: TopicDecision[]; start: number } | null>(null);
  const older = useOlderDecisions(net, frozen?.start ?? null, frozen !== null);
  const clock = useClock();
  if (!agent) {
    if (state.isError)
      return <RetryNote text={HOUSE.decisions.failed} onRetry={() => void state.refetch()} />;
    return <DecisionsSkeleton />;
  }
  if (agent.decisions === null)
    return <RetryNote text={HOUSE.decisions.failed} onRetry={() => void state.refetch()} />;
  const seen = new Set<number>();
  const rows = [
    ...agent.decisions,
    ...(frozen?.head ?? []),
    ...(older.data?.pages.flatMap((p) => p.decisions) ?? []),
  ]
    .filter((d) => {
      if (seen.has(d.n)) return false;
      seen.add(d.n);
      return true;
    })
    .sort((a, b) => b.sequence - a.sequence);
  // Before its first older page arrives an infinite query has no next page yet: the button stays, spinning.
  const more = frozen === null ? agent.decisionsNext !== null : older.isPending || older.hasNextPage;
  const latest = agent.decisions;
  const next = agent.decisionsNext;
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-center justify-between gap-2 text-body-3 text-neutral2">
        <span>
          {HOUSE.decisions.blurb} · {HOUSE.decisions.zone(clock.zoneName)}
        </span>
        {agent.topic ? (
          <HashscanLink href={hashscanTopic(net, agent.topic)}>{HOUSE.decisions.all}</HashscanLink>
        ) : null}
      </p>
      {rows.length === 0 ? (
        <EmptyNote title={HOUSE.decisions.empty} />
      ) : (
        <ol className="flex flex-col">
          {rows.map((d) => (
            <DecisionRow key={d.n} net={net} d={d} />
          ))}
        </ol>
      )}
      {older.isError ? (
        <RetryNote text={HOUSE.decisions.failed} onRetry={() => void older.refetch()} />
      ) : more ? (
        <Button
          emphasis="tertiary"
          size="small"
          loading={older.isFetching}
          onClick={() => {
            if (frozen === null && next !== null) setFrozen({ head: latest, start: next });
            else void older.fetchNextPage();
          }}
          className="self-center"
        >
          {HOUSE.decisions.more}
        </Button>
      ) : null}
    </div>
  );
}

/** One decision: what it set out to do and how it ended, why, its checks, its record on HCS and its transaction. */
function DecisionRow({ net, d }: { net: Network; d: TopicDecision }) {
  const clock = useClock();
  const failed = d.checks.filter((c) => !c.pass).length;
  return (
    <li key={d.n} className="flex flex-col gap-1.5 border-t border-surface3 py-3.5 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-body-2 text-neutral1">{actionLabel(d)}</span>
        <span className={cn("rounded-8 px-1.5 py-0.5 text-button-4", OUTCOME_TONE[d.outcome])}>
          {HOUSE.decisions.outcome[d.outcome]}
        </span>
        <time
          dateTime={new Date(d.atMs).toISOString()}
          className="ml-auto text-body-4 text-neutral2 tabular-nums"
        >
          {clock.clock(d.atMs, true)}
        </time>
      </div>
      <p className="text-body-3 text-neutral2">{d.why}</p>
      {d.checks.length > 0 ? (
        <details className="group text-body-4">
          <summary className="w-fit cursor-pointer list-none text-neutral2 hover:text-neutral1 [&::-webkit-details-marker]:hidden">
            {HOUSE.decisions.checks} · {d.checks.length - failed} {HOUSE.decisions.passed.toLowerCase()}
            {failed > 0 ? (
              <span className="text-critical">
                {" "}
                · {failed} {HOUSE.decisions.failedCheck.toLowerCase()}
              </span>
            ) : null}
          </summary>
          <ul className="mt-1.5 flex flex-col gap-1 rounded-12 bg-surface2 p-2.5">
            {d.checks.map((c) => (
              <li key={c.name} className="flex flex-wrap justify-between gap-x-3 tabular-nums">
                <span className="text-neutral2">{sentence(c.name)}</span>
                <CheckFigures value={c.value} limit={c.limit} pass={c.pass} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-4">
        <HashscanLink href={hashscanAt(net, d.consensus)}>{HOUSE.decisions.record(d.sequence)}</HashscanLink>
        {d.execution ? (
          d.execution.tx ? (
            <HashscanLink href={hashscanTx(net, d.execution.tx)}>
              {HOUSE.decisions.execution[d.execution.status]}
            </HashscanLink>
          ) : (
            <span className="text-neutral2">{HOUSE.decisions.execution[d.execution.status]}</span>
          )
        ) : d.outcome === "act" ? (
          <span className="text-neutral2">{HOUSE.decisions.pending}</span>
        ) : null}
      </div>
    </li>
  );
}
