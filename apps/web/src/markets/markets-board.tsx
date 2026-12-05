"use client";

import { type Cadence, type ConditionId, type EntityId, entityIdToEvmAddress } from "@kakehiki/core";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { MARKETS } from "@/copy/web";
import { Button } from "@/kit/button";
import { Segmented } from "@/kit/segmented";
import { useHydrated } from "@/kit/use-hydrated";
import { useNow } from "@/live/clock";
import { liveStream, useLive } from "@/live/stream";
import type { Board } from "@/server/market";
import { useDeviceSettings } from "@/settings/store";
import { useConnections } from "@/wallet/active-account";
import { faces } from "./chart-faces";
import { formatAgo } from "./format";
import { HeroCard, HeroSkeleton } from "./hero-card";
import { LatestCalls } from "./latest-calls";
import { seriesHref } from "./model";
import { AccountNeedsYou } from "./needs-you-strip";
import { SeriesCard, SeriesCardSkeleton } from "./series-card";
import { busiest, freshStatus, seriesNow } from "./series-now";
import { blocked, laneLine } from "./stop-copy";
import { useBoard } from "./use-board";

type CadenceFilter = "all" | Cadence;

/** Stops that hold every series at once: said in full once, in the hero, and pointed at from each card. */
const WIDE_STOPS: ReadonlySet<ConditionId> = new Set<ConditionId>([
  "network-not-live",
  "maintenance",
  "house-holding",
  "house-paused",
  "oracle-stale",
]);

/** No message from the stream for this long, and the page says it isn't updating. */
const SILENT_MS = 60_000;

/**
 * Markets: the busiest series as a live card, every series as a card under a round-length control, and the latest
 * calls beside them (under them on smaller screens). Draws from the server's board at once, then lives on the stream.
 */
export function MarketsBoard({ initial, houseFace }: { initial: Board | null; houseFace: string }) {
  const clock = useClock();
  const hydrated = useHydrated();
  const settings = useDeviceSettings();
  // The server drew the network in its cookie: keep it until the browser's own setting takes over.
  const net = hydrated ? settings.network : (initial?.net ?? settings.network);
  const { board, error, refetch } = useBoard(net, initial);
  const view = useLive(net);
  const nowMs = useNow(board?.nowMs ?? initial?.nowMs ?? 0);
  const { active, restoring } = useConnections();
  const [cadence, setCadence] = useState<CadenceFilter>("all");
  const [mountedAt] = useState(() => Date.now());

  if (!board) {
    return error ? <LoadFailed onRetry={refetch} /> : <MarketsSkeleton />;
  }

  const status = freshStatus(board, view);
  const all = board.series.map((s) => seriesNow(board, s, view, nowMs));
  const hero = busiest(all);
  const heroStop = hero ? blocked(hero, net, status, nowMs, clock) : null;
  const count = (c: Cadence | null) =>
    all.filter((s) => c === null || s.cadence === c).reduce((sum, s) => sum + s.calls, 0);
  const shown = all.filter((s) => cadence === "all" || s.cadence === cadence);
  const mine = [
    active?.evmAddress?.toLowerCase(),
    active?.accountId ? entityIdToEvmAddress(active.accountId as EntityId).toLowerCase() : undefined,
  ].filter((a): a is string => typeof a === "string");

  const lastHeard = view.net === net && view.heardAt > 0 ? view.heardAt : mountedAt;
  const silent = hydrated && nowMs - lastHeard > SILENT_MS;
  const newest = Math.max(...all.map((s) => s.spotMs ?? 0));

  return (
    <div className="flex flex-col gap-6">
      <h1 className="sr-only">{MARKETS.title}</h1>
      {silent ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-16 bg-warning-secondary px-4 py-3"
        >
          <p className="text-body-3 text-warning-ink">
            {MARKETS.notUpdating(newest > 0 ? formatAgo(newest, nowMs).replace(" ago", "") : "a while")}
          </p>
          <Button variant="warning" emphasis="tertiary" size="xsmall" onClick={() => liveStream().retry()}>
            <RefreshCw aria-hidden />
            {MARKETS.retry}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 xxl:grid-cols-[minmax(0,1fr)_360px] xxl:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {hydrated && active ? <AccountNeedsYou net={net} account={active} /> : null}
          {hero ? (
            <HeroCard
              series={hero}
              net={net}
              nowMs={nowMs}
              blocked={heroStop}
              line={laneLine(hero, nowMs, clock)}
              visitor={hydrated && !restoring && active === null}
              faces={faces(
                board.calls,
                { asset: hero.asset, cadence: hero.cadence, startMs: hero.live.startMs },
                board.house,
                mine,
                clock,
              )}
            />
          ) : null}

          <section aria-labelledby="series-heading" className="flex flex-col gap-4">
            <h2 id="series-heading" className="sr-only">
              {MARKETS.cadenceLabel}
            </h2>
            <div className="w-full md:w-80">
              <Segmented<CadenceFilter>
                label={MARKETS.cadenceLabel}
                value={cadence}
                onValueChange={setCadence}
                options={[
                  { value: "all", label: MARKETS.all, count: count(null) },
                  { value: "5m", label: MARKETS.cadence["5m"], count: count("5m") },
                  { value: "15m", label: MARKETS.cadence["15m"], count: count("15m") },
                ]}
              />
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {shown.map((s) => {
                const stop = blocked(s, net, status, nowMs, clock);
                return (
                  <SeriesCard
                    key={`${s.asset}-${s.cadence}`}
                    series={s}
                    nowMs={nowMs}
                    blocked={stop}
                    // A stop over every series (a hold, a pause) in the hero's own words: the hero says it in full.
                    said={stop !== null && WIDE_STOPS.has(stop.id) && stop.copy === heroStop?.copy}
                    line={laneLine(s, nowMs, clock)}
                  />
                );
              })}
            </div>
          </section>
        </div>

        <LatestCalls
          className="xxl:sticky xxl:top-[88px]"
          calls={board.calls}
          house={board.house}
          houseFace={houseFace}
          mine={mine}
          nowMs={nowMs}
          emptyHref={hero ? seriesHref(hero.asset, hero.cadence) : "/markets/btc/5m"}
        />
      </div>
    </div>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-24 border border-surface3 bg-surface1 p-6 sm:p-8"
    >
      <h1 className="text-heading-3 text-neutral1">{MARKETS.loadFailed}</h1>
      <p className="text-body-2 text-neutral2">{MARKETS.loadFailedBody}</p>
      <Button size="small" emphasis="secondary" onClick={onRetry}>
        <RefreshCw aria-hidden />
        {MARKETS.retry}
      </Button>
    </div>
  );
}

/** The page's shape while the board loads: the hero, the control, six cards and the calls. */
export function MarketsSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy>
      <h1 className="sr-only">{MARKETS.title}</h1>
      <div className="grid gap-6 xxl:grid-cols-[minmax(0,1fr)_360px] xxl:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <HeroSkeleton />
          <span aria-hidden className="h-9 w-full animate-pulse rounded-20 bg-skeleton md:w-80" />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {["a", "b", "c", "d", "e", "f"].map((k) => (
              <SeriesCardSkeleton key={k} />
            ))}
          </div>
        </div>
        <div aria-hidden className="flex flex-col gap-3 rounded-24 border border-surface3 bg-surface1 p-4">
          <span className="h-5 w-28 animate-pulse rounded-full bg-surface3" />
          {["a", "b", "c", "d", "e"].map((k) => (
            <span key={k} className="flex items-center gap-3 py-1">
              <span className="size-8 animate-pulse rounded-full bg-surface3" />
              <span className="h-4 flex-1 animate-pulse rounded-full bg-skeleton" />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
