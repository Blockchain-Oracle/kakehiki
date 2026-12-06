"use client";

import { type Asset, CADENCES, type Cadence, type EntityId, entityIdToEvmAddress } from "@kakehiki/core";
import { ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { MARKETS, SERIES, TICKET } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Sheet } from "@/kit/sheet";
import { useHydrated } from "@/kit/use-hydrated";
import { useNow } from "@/live/clock";
import { useLive } from "@/live/stream";
import type { Board } from "@/server/market";
import { useDeviceSettings } from "@/settings/store";
import { useConnections } from "@/wallet/active-account";
import { AssetLogo } from "./asset-logo";
import { faces } from "./chart-faces";
import { EndsIn } from "./ends-in";
import { formatAgo, formatCents, formatPrice, formatSigned, priceAge } from "./format";
import { seriesHref } from "./model";
import { NotUpdating } from "./not-updating";
import { type ProofRound, ProofSheet } from "./proof-sheet";
import { ReviewCall } from "./review-call";
import { SeriesChart } from "./series-chart";
import { type SeriesExtra, SeriesHistory, useSeriesPages } from "./series-history";
import { freshStatus, type SeriesNow, seriesNow } from "./series-now";
import { Stamp } from "./stamp";
import { blocked } from "./stop-copy";
import { Ticket } from "./ticket";
import { useBoard } from "./use-board";
import { useTicket } from "./use-ticket";
import { WindowChart } from "./window-chart";
import { YourCalls } from "./your-calls";

const SILENT_MS = 60_000;

/**
 * A series page: the live round (its price to beat, what the side behind needs, the chart), the last round's result,
 * the ticket (a rail from 1024 px, under the chart on tablets, a bottom sheet from the Up/Down bar on phones), and the
 * series' history: past rounds with their proofs, its latest calls and how a round works.
 */
export function SeriesBoard({
  asset,
  cadence,
  initial,
  extra,
  houseFace,
}: {
  asset: Asset;
  cadence: Cadence;
  initial: Board | null;
  extra: SeriesExtra | null;
  houseFace: string;
}) {
  const hydrated = useHydrated();
  const settings = useDeviceSettings();
  const net = hydrated ? settings.network : (initial?.net ?? settings.network);
  const { board, error, refetch } = useBoard(net, initial);
  const view = useLive(net);
  const nowMs = useNow(board?.nowMs ?? initial?.nowMs ?? 0);
  const [mountedAt] = useState(() => Date.now());

  if (!board) return error ? <LoadFailed onRetry={refetch} /> : <SeriesSkeleton />;
  const row = board.series.find((s) => s.asset === asset && s.cadence === cadence);
  if (!row) return <LoadFailed onRetry={refetch} />;
  const series = seriesNow(board, row, view, nowMs);
  const status = freshStatus(board, view);
  const lastHeard = view.net === net && view.heardAt > 0 ? view.heardAt : mountedAt;
  // How long the stream has been quiet, said from its last message (a board refetch may seed a newer second).
  const silent =
    hydrated && nowMs - lastHeard > SILENT_MS
      ? view.heardAt > 0
        ? formatAgo(lastHeard, nowMs).replace(" ago", "")
        : "a while"
      : null;

  return (
    <SeriesLive
      board={board}
      series={series}
      status={status}
      nowMs={nowMs}
      silent={silent}
      extra={extra}
      houseFace={houseFace}
    />
  );
}

function SeriesLive({
  board,
  series,
  status,
  nowMs,
  silent,
  extra,
  houseFace,
}: {
  board: Board;
  series: SeriesNow;
  status: ReturnType<typeof freshStatus>;
  nowMs: number;
  /** The stream's silence, as an age ("2 min"), once it's long enough to say so. */
  silent: string | null;
  extra: SeriesExtra | null;
  houseFace: string;
}) {
  const clock = useClock();
  const net = board.net;
  const stop = blocked(series, net, status, nowMs, clock);
  const ticket = useTicket({ net, series, status, stop: series.stop ? stop : null, nowMs });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [proofOf, setProofOf] = useState<ProofRound | null>(null);
  const { active } = useConnections();
  const mine = [
    active?.evmAddress?.toLowerCase(),
    active?.accountId ? entityIdToEvmAddress(active.accountId as EntityId).toLowerCase() : undefined,
  ].filter((a): a is string => typeof a === "string");
  const cadenceLabel = MARKETS.cadence[series.cadence];
  // The live round's calls for the chart's faces: the series' own list, and the market's latest (read as the board
  // refreshes) for any call newer than it.
  const pages = useSeriesPages(net, series, extra);
  const calls = [
    ...new Map(
      [...(pages.data?.pages[0]?.calls ?? []), ...board.calls].map((c) => [c.positionId, c]),
    ).values(),
  ];
  const roundFaces = faces(
    calls,
    { asset: series.asset, cadence: series.cadence, startMs: series.live.startMs },
    board.house,
    mine,
    clock,
  );

  return (
    <div className="flex flex-col gap-6">
      {silent ? <NotUpdating age={silent} /> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-x-20">
        <div className="flex min-w-0 flex-col gap-6">
          <Header series={series} nowMs={nowMs} />
          <RoundSummary series={series} nowMs={nowMs} />
          <SeriesChart series={series} faces={roundFaces} className="h-[220px] md:h-[360px]" />
          <LastRound
            series={series}
            onProof={() =>
              setProofOf({
                startMs: series.previous.startMs,
                endMs: series.previous.endMs,
                open: series.previous.round?.strike ?? series.previous.strike ?? null,
                close: series.previous.round?.close ?? null,
              })
            }
          />
          <YourCalls ticket={ticket} onProof={setProofOf} />

          <Ticket ticket={ticket} className="hidden md:flex xl:hidden" />

          <SeriesHistory
            net={net}
            series={series}
            extra={extra}
            house={board.house}
            houseFace={houseFace}
            mine={mine}
            nowMs={nowMs}
            onProof={setProofOf}
          />
        </div>

        <aside aria-label={TICKET.lane} className="hidden xl:block xl:sticky xl:top-[88px]">
          <Ticket ticket={ticket} />
        </aside>
      </div>

      {/* Phones: Up and Down stay in reach; either opens the ticket as a sheet with that side chosen. While the series
          can't take a call the bar says why in one line, and opens the ticket, which shows the fix. */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-surface3 border-t bg-surface1 p-3 md:hidden">
        {stop ? (
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-16 bg-surface2 px-4 text-left active:scale-[0.99]"
          >
            <span role="status" className="line-clamp-2 min-w-0 text-body-3 text-neutral2">
              {stop.copy}
            </span>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-button-3 text-accent1-ink">
              {TICKET.seeWhy}
              <ChevronRight aria-hidden className="size-4" />
            </span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {(["up", "down"] as const).map((side) => {
              const q = series.quote?.[side] ?? null;
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => {
                    ticket.setSide(side);
                    setSheetOpen(true);
                  }}
                  className={cn(
                    "flex min-h-12 items-center justify-center gap-1.5 rounded-16 text-button-2 tabular-nums active:scale-[0.98]",
                    side === "up" ? "bg-up text-on-fill" : "bg-down text-on-fill",
                  )}
                >
                  {TICKET.phone.open(side === "up" ? MARKETS.up : MARKETS.down)}
                  {q ? <span className="opacity-90">{formatCents(q.price)}</span> : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <Sheet
        open={sheetOpen && !ticket.reviewOpen}
        onOpenChange={setSheetOpen}
        title={`${MARKETS.upOrDown(series.asset)} · ${cadenceLabel}`}
      >
        <div className="flex flex-col gap-3">
          <WindowChart
            asset={series.asset}
            startMs={series.live.startMs}
            endMs={series.live.endMs}
            strike={series.live.strike?.price ?? null}
            // Short screens give the ticket the room: its button stays above the fold at 390×700.
            className="h-24 [@media(max-height:760px)]:hidden"
            label={MARKETS.seeSeries(series.asset, cadenceLabel)}
          />
          <Ticket ticket={ticket} className="border-0 p-0" />
        </div>
      </Sheet>
      <ProofSheet
        net={net}
        asset={series.asset}
        cadence={series.cadence}
        round={proofOf}
        onClose={() => setProofOf(null)}
      />
      <ReviewCall ticket={ticket} />
    </div>
  );
}

function Header({ series, nowMs }: { series: SeriesNow; nowMs: number }) {
  const clock = useClock();
  const cadences = Object.keys(CADENCES) as Cadence[];
  return (
    <header className="flex flex-col gap-3">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-body-3 text-neutral2">
        <Link href="/" className="hover:text-neutral1">
          {SERIES.crumb}
        </Link>
        <ChevronRight aria-hidden className="size-4 text-neutral3" />
        <span>{series.asset}</span>
        <ChevronRight aria-hidden className="size-4 text-neutral3" />
        <span aria-current="page" className="text-neutral1">
          {MARKETS.cadence[series.cadence]}
        </span>
      </nav>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <AssetLogo asset={series.asset} className="size-8 shrink-0 md:size-10" />
          <h1 className="min-w-0 text-subheading-1 text-neutral1 tabular-nums md:text-heading-3">
            {MARKETS.upOrDown(series.asset)}
            <span className="text-neutral2"> · {clock.window(series.live.startMs, series.live.endMs)}</span>
          </h1>
        </div>
        <div className="flex items-center gap-1 rounded-16 border border-surface3 p-1">
          {cadences.map((c) => (
            <Link
              key={c}
              href={seriesHref(series.asset, c)}
              prefetch={false}
              aria-current={c === series.cadence ? "page" : undefined}
              className={cn(
                "min-h-7 rounded-12 px-3 py-1 text-button-4",
                c === series.cadence ? "bg-surface3 text-neutral1" : "text-neutral2 hover:text-neutral1",
              )}
            >
              {MARKETS.cadence[c]}
            </Link>
          ))}
        </div>
        <EndsIn
          endMs={series.live.endMs}
          nowMs={nowMs}
          delayed={priceAge(series.spotMs, nowMs) !== null}
          className="ml-auto text-body-2"
        />
      </div>
    </header>
  );
}

/** The price to beat, what the side that's behind needs, and the live price. */
function RoundSummary({ series, nowMs }: { series: SeriesNow; nowMs: number }) {
  const strike = series.live.strike?.price ?? null;
  const spot = series.spot;
  const age = priceAge(series.spotMs, nowMs);
  const delta = strike !== null && spot !== null ? spot - strike : null;
  const needs =
    delta === null
      ? null
      : delta < 0
        ? SERIES.upNeeds(formatSigned(-delta, strike ?? undefined))
        : delta > 0
          ? SERIES.downNeeds(formatSigned(-delta, strike ?? undefined))
          : SERIES.tied;
  return (
    <dl className="grid grid-cols-2 gap-4 sm:flex sm:gap-10">
      <div>
        <dt className="text-body-3 text-neutral2">{MARKETS.priceToBeat}</dt>
        <dd className="text-heading-3 text-neutral1 tabular-nums">
          {strike !== null ? (
            formatPrice(strike)
          ) : (
            <span className="text-neutral3">{MARKETS.openingPrice}</span>
          )}
        </dd>
        {needs ? (
          <dd
            // In the colour of the side it names: "Down needs" in Down's red, never the leader's green.
            className={cn(
              "text-body-3 tabular-nums",
              !delta ? "text-neutral2" : delta < 0 ? "text-up" : "text-down",
            )}
          >
            {needs}
          </dd>
        ) : null}
      </div>
      <div>
        <dt className="text-body-3 text-neutral2">{MARKETS.livePrice}</dt>
        <dd className="text-heading-3 text-neutral1 tabular-nums">
          {spot !== null ? formatPrice(spot) : <span className="text-neutral3">{MARKETS.noPrice}</span>}
        </dd>
        {age ? <dd className="text-body-3 text-warning-ink tabular-nums">{age}</dd> : null}
      </div>
    </dl>
  );
}

/**
 * The round that just ended: waiting for its closing price, its result stamped with the closing price and second,
 * or refunded. Untraded rounds read their result from the archived proof.
 */
/** The round that just ended: its result stamp, closing price and second, the price it had to beat, and its Proof. */
function LastRound({ series, onProof }: { series: SeriesNow; onProof: () => void }) {
  const clock = useClock();
  const prev = series.previous;
  const open = prev.round?.strike?.price ?? prev.strike?.price ?? null;
  const close = prev.round?.close?.price ?? null;
  const time = clock.clock(prev.endMs, true);
  let body: React.ReactNode;
  if (prev.round?.status === "voided") {
    body = (
      <>
        <Stamp tone="neutral">{SERIES.refunded}</Stamp>
        <span className="text-neutral2">{SERIES.refundedWhy(time)}</span>
      </>
    );
  } else if (open !== null && close !== null) {
    const upWon = prev.round?.upWon ?? close >= open;
    body = (
      <>
        <Stamp tone={upWon ? "up" : "down"}>{SERIES.won(upWon ? MARKETS.up : MARKETS.down)}</Stamp>
        <span className="text-neutral1 tabular-nums">{SERIES.stampAt(formatPrice(close), time)}</span>
        <span className="text-neutral2 tabular-nums">
          {MARKETS.priceToBeat} {formatPrice(open)}
        </span>
      </>
    );
  } else {
    body = <span className="text-neutral2">{SERIES.waitingClose(time)}</span>;
  }
  return (
    <section
      aria-label={SERIES.previous}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-16 border border-surface3 px-4 py-3 text-body-3"
    >
      <span className="text-neutral2 tabular-nums">
        {SERIES.previous} · {clock.window(prev.startMs, prev.endMs)}
      </span>
      {body}
      {open !== null || close !== null ? (
        <button
          type="button"
          onClick={onProof}
          className="-my-2 inline-flex min-h-11 items-center px-1 text-button-3 text-accent1-ink hover:underline max-md:basis-full md:ml-auto"
        >
          {SERIES.past.proof}
        </button>
      ) : null}
    </section>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-24 border border-surface3 bg-surface1 p-6 sm:p-8"
    >
      <h1 className="text-heading-3 text-neutral1">{SERIES.loadFailed}</h1>
      <p className="text-body-2 text-neutral2">{MARKETS.loadFailedBody}</p>
      <Button size="small" emphasis="secondary" onClick={onRetry}>
        <RefreshCw aria-hidden />
        {MARKETS.retry}
      </Button>
    </div>
  );
}

/** The page's shape while the board loads. */
export function SeriesSkeleton() {
  return (
    <div aria-busy className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-x-20">
      <div className="flex min-w-0 flex-col gap-6">
        <span className="h-4 w-40 animate-pulse rounded-full bg-skeleton" />
        <span className="flex items-center gap-4">
          <span className="size-10 animate-pulse rounded-full bg-surface3" />
          <span className="h-7 w-72 animate-pulse rounded-full bg-surface3" />
        </span>
        <span className="flex gap-10">
          <span className="h-12 w-40 animate-pulse rounded-12 bg-skeleton" />
          <span className="h-12 w-40 animate-pulse rounded-12 bg-skeleton" />
        </span>
        <span className="h-[220px] animate-pulse rounded-16 bg-skeleton md:h-[360px]" />
      </div>
      <div className="hidden h-[520px] animate-pulse rounded-24 bg-skeleton xl:block" />
    </div>
  );
}
