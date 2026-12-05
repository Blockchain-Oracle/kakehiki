"use client";

import type { Network } from "@kakehiki/core";
import type { CallRow } from "@kakehiki/db";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useState } from "react";
import { MARKETS, SERIES } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { useChainEvents } from "@/live/stream";
import type { PastRound, SeriesPage } from "@/server/market";
import { formatPrice, formatWindow } from "./format";
import { CallList } from "./latest-calls";
import { ASSET_SLUG, windowsAt } from "./model";
import type { SeriesNow } from "./series-now";

export interface SeriesExtra {
  past: SeriesPage;
  calls: CallRow[];
  /** When the server read it: its first page belongs to the round live then. */
  readAtMs: number;
}

type Tab = "past" | "activity" | "about";
type Page = { past: SeriesPage; calls: CallRow[] | null };

/** A finished round's result as a stamp: on chain when anyone traded it, else from the archived opening and closing. */
export function roundResult(r: PastRound): "up" | "down" | "refunded" | "settling" | "waiting" | "none" {
  if (r.status === "voided") return "refunded";
  if (r.status === "settled") return r.upWon ? "up" : "down";
  if (r.open && r.close)
    return r.status === "open" ? "settling" : r.close.price >= r.open.price ? "up" : "down";
  if (r.status === "open") return "waiting";
  return "none";
}

/** Where a round's result comes from: the chain when anyone traded it, else the archived proofs, else the feed. */
function sourceLine(r: PastRound): string {
  if (r.positionCount > 0) return SERIES.past.onChain(r.positionCount);
  const proven = (s: PastRound["open"]) => s === null || s.source === "chain" || s.source === "archive";
  return proven(r.open) && proven(r.close) ? SERIES.past.quiet : SERIES.past.feedOnly;
}

const STAMP: Record<ReturnType<typeof roundResult>, { text: string; tone: string }> = {
  up: { text: SERIES.past.up, tone: "bg-up-secondary text-up" },
  down: { text: SERIES.past.down, tone: "bg-down-secondary text-down" },
  refunded: { text: SERIES.past.refunded, tone: "bg-surface3 text-neutral2" },
  settling: { text: SERIES.past.open_, tone: "bg-surface3 text-neutral2" },
  waiting: { text: SERIES.past.waiting, tone: "bg-surface3 text-neutral2" },
  none: { text: SERIES.past.noPrice, tone: "bg-surface3 text-neutral3" },
};

/**
 * A series' rounds and its latest calls, a page at a time: the first page follows the live round (so a round that ends
 * moves into the table by itself) and is read again until the round that just ended has its result. Shared by the
 * history tabs and the round chart's faces (one cache entry, one read).
 */
export function useSeriesPages(net: Network, series: SeriesNow, extra: SeriesExtra | null) {
  const slug = ASSET_SLUG[series.asset];
  const serverLive = extra ? windowsAt(series.cadence, extra.readAtMs).live.startMs : null;
  return useInfiniteQuery({
    queryKey: ["series", net, series.asset, series.cadence, series.live.startMs],
    queryFn: async ({ pageParam }): Promise<Page> => {
      const before = pageParam === null ? "" : `&before=${pageParam}`;
      const response = await fetch(
        `/api/market/series?net=${net}&asset=${slug}&cadence=${series.cadence}${before}`,
      );
      if (!response.ok) throw new Error(`series ${response.status}`);
      return (await response.json()) as Page;
    },
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.past.before,
    initialData:
      extra && serverLive === series.live.startMs
        ? { pages: [{ past: extra.past, calls: extra.calls }], pageParams: [null] }
        : undefined,
    // The round that just ended waits for its closing price and settlement: read again until it has them.
    refetchInterval: (query) => {
      const newest = query.state.data?.pages[0]?.past.rounds[0];
      return newest &&
        (roundResult(newest) === "settling" || roundResult(newest) === "waiting" || !newest.close)
        ? 10_000
        : false;
    },
  });
}

/**
 * Under the chart: the series' past rounds (every round, 20 a page, with its prices, result and where the result
 * comes from), its latest calls by anyone, and how a round works. The first page follows the live round, so a round
 * that ends moves into the table by itself.
 */
export function SeriesHistory({
  net,
  series,
  extra,
  house,
  houseFace,
  mine,
  nowMs,
  onProof,
}: {
  net: Network;
  series: SeriesNow;
  extra: SeriesExtra | null;
  house: string | null;
  houseFace: string;
  mine: readonly string[];
  nowMs: number;
  onProof: (round: PastRound) => void;
}) {
  const [tab, setTab] = useState<Tab>("past");
  const queryClient = useQueryClient();
  const past = useSeriesPages(net, series, extra);
  const refresh = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: ["series", net, series.asset, series.cadence] }),
    [queryClient, net, series.asset, series.cadence],
  );
  useChainEvents(refresh);

  const rounds = past.data?.pages.flatMap((p) => p.past.rounds) ?? [];
  const calls = past.data?.pages[0]?.calls ?? [];
  const tabs: { value: Tab; label: string }[] = [
    { value: "past", label: SERIES.tabs.past },
    { value: "activity", label: SERIES.tabs.activity },
    { value: "about", label: SERIES.tabs.about },
  ];

  return (
    <section aria-label={SERIES.tabsLabel} className="flex flex-col gap-4">
      <div role="tablist" aria-label={SERIES.tabsLabel} className="flex gap-6 border-surface3 border-b">
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            id={`tab-${t.value}`}
            aria-selected={tab === t.value}
            aria-controls={`panel-${t.value}`}
            onClick={() => setTab(t.value)}
            className={cn(
              "-mb-px border-b-2 pb-2 text-subheading-2 outline-none focus-visible:text-neutral1",
              tab === t.value
                ? "border-neutral1 text-neutral1"
                : "border-transparent text-neutral2 hover:text-neutral1",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "past" ? (
          past.isPending ? (
            <RowsSkeleton />
          ) : past.isError && rounds.length === 0 ? (
            <Failed text={SERIES.past.failed} onRetry={() => void past.refetch()} />
          ) : rounds.length === 0 ? (
            <Empty title={SERIES.past.empty} body={SERIES.past.emptyBody} />
          ) : (
            <div className="flex flex-col gap-3">
              <PastTable rounds={rounds} onProof={onProof} />
              {past.hasNextPage ? (
                <Button
                  emphasis="tertiary"
                  size="small"
                  loading={past.isFetchingNextPage}
                  onClick={() => void past.fetchNextPage()}
                  className="self-center"
                >
                  {SERIES.past.older}
                </Button>
              ) : null}
            </div>
          )
        ) : tab === "activity" ? (
          calls.length === 0 ? (
            <Empty title={SERIES.activityEmpty} body={SERIES.activityEmptyBody} />
          ) : (
            <CallList
              calls={calls}
              house={house}
              houseFace={houseFace}
              mine={mine}
              nowMs={nowMs}
              className="md:grid-cols-2"
            />
          )
        ) : (
          <div className="flex max-w-[640px] flex-col gap-3">
            <h3 className="text-subheading-2 text-neutral1">{SERIES.about.title}</h3>
            <p className="text-body-2 text-neutral2">{SERIES.about.body}</p>
            <p className="flex flex-wrap gap-x-4 text-button-3">
              <Link href="/house" prefetch={false} className="text-accent1-ink hover:underline">
                {SERIES.about.house}
              </Link>
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Rounds as a table from 640 px, as two-line rows on phones. */
function PastTable({ rounds, onProof }: { rounds: PastRound[]; onProof: (round: PastRound) => void }) {
  return (
    <>
      <table className="hidden w-full text-left text-body-3 tabular-nums md:table">
        <thead className="text-body-4 text-neutral2">
          <tr>
            <th className="py-2 pr-3 font-normal">{SERIES.past.round}</th>
            <th className="py-2 pr-3 text-right font-normal">{SERIES.past.open}</th>
            <th className="py-2 pr-3 text-right font-normal">{SERIES.past.close}</th>
            <th className="py-2 pr-3 font-normal">{SERIES.past.result}</th>
            <th className="py-2 text-right font-normal">
              <span className="sr-only">{SERIES.past.proof}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rounds.map((r) => {
            const result = roundResult(r);
            return (
              <tr key={r.startMs} className="border-surface3 border-t">
                <td className="py-2.5 pr-3 text-neutral1">{formatWindow(r.startMs, r.endMs)}</td>
                <td className="py-2.5 pr-3 text-right text-neutral1">
                  {r.open ? formatPrice(r.open.price) : "—"}
                </td>
                <td className="py-2.5 pr-3 text-right text-neutral1">
                  {r.close ? formatPrice(r.close.price) : "—"}
                </td>
                <td className="py-2.5 pr-3">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={cn("rounded-8 px-2 py-0.5 text-button-4", STAMP[result].tone)}>
                      {STAMP[result].text}
                    </span>
                    <span className="text-body-4 text-neutral2">{sourceLine(r)}</span>
                  </span>
                </td>
                <td className="py-2.5 text-right">
                  {r.open || r.close ? (
                    <button
                      type="button"
                      onClick={() => onProof(r)}
                      className="text-button-3 text-accent1-ink hover:underline"
                    >
                      {SERIES.past.proof}
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="flex flex-col md:hidden">
        {rounds.map((r) => {
          const result = roundResult(r);
          return (
            <li
              key={r.startMs}
              className="grid grid-cols-[1fr_auto] gap-x-3 border-surface3 border-t py-3 tabular-nums"
            >
              <span className="text-body-3 text-neutral1">{formatWindow(r.startMs, r.endMs)}</span>
              <span
                className={cn("justify-self-end rounded-8 px-2 py-0.5 text-button-4", STAMP[result].tone)}
              >
                {STAMP[result].text}
              </span>
              <span className="text-body-4 text-neutral2">
                {r.open ? formatPrice(r.open.price) : "—"} → {r.close ? formatPrice(r.close.price) : "—"}
              </span>
              {r.open || r.close ? (
                <button
                  type="button"
                  onClick={() => onProof(r)}
                  className="justify-self-end text-button-4 text-accent1-ink"
                >
                  {SERIES.past.proof}
                </button>
              ) : (
                <span />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function RowsSkeleton() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-2">
      <span className="sr-only">{SERIES.past.loading}</span>
      {["a", "b", "c", "d", "e"].map((k) => (
        <span key={k} className="h-10 animate-pulse rounded-12 bg-surface2" />
      ))}
    </div>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-16 bg-surface2 p-4">
      <p className="text-body-3 text-neutral1">{title}</p>
      <p className="text-body-4 text-neutral2">{body}</p>
    </div>
  );
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-16 bg-surface2 p-4">
      <p className="text-body-3 text-neutral1">{text}</p>
      <Button size="xsmall" emphasis="secondary" onClick={onRetry}>
        {MARKETS.retry}
      </Button>
    </div>
  );
}
