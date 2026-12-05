"use client";

import type { Condition } from "@kakehiki/core";
import Link from "next/link";
import { useClock } from "@/clock/use-clock";
import { MARKETS } from "@/copy/web";
import { cn } from "@/kit/cn";
import { Parts, partsOf } from "@/kit/parts";
import { AssetLogo } from "./asset-logo";
import { EndsIn } from "./ends-in";
import { formatPercent, formatPrice, priceAge } from "./format";
import { seriesHref } from "./model";
import type { SeriesNow } from "./series-now";
import { SideButtons } from "./side-buttons";
import { WindowChart } from "./window-chart";

/**
 * One series on Markets: its logo and live round, the price against the price to beat, the round so far as a line,
 * Up and Down as they'd buy now, and what the buttons buy. The whole card opens the series page; the buttons open it
 * with a side chosen.
 */
export function SeriesCard({
  series,
  nowMs,
  blocked,
  said = false,
  line,
}: {
  series: SeriesNow;
  nowMs: number;
  blocked: Condition | null;
  /** The stop is the hero's own, said in full there: the card only points at it. */
  said?: boolean;
  line: string;
}) {
  const clock = useClock();
  const { asset, cadence, live, spot } = series;
  const strike = live.strike?.price ?? null;
  const change = spot !== null && strike !== null ? (spot - strike) / strike : null;
  const age = priceAge(series.spotMs, nowMs);
  const cadenceLabel = MARKETS.cadence[cadence];
  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col gap-3 rounded-20 border border-surface3 bg-surface1 p-4",
        "transition-colors duration-100 hover:border-surface3-hovered hover:bg-surface1-hovered",
      )}
    >
      <header className="flex items-center gap-2.5">
        <AssetLogo asset={asset} className="size-8" />
        {/* The timer shares the asset's line, so the round's window below has the card's width and never wraps
            beside it (every card's header the same height). */}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-subheading-2 text-neutral1">
              <Link
                href={seriesHref(asset, cadence)}
                prefetch={false}
                className="outline-none after:absolute after:inset-0 after:rounded-20 focus-visible:after:outline-2 focus-visible:after:outline-neutral1"
              >
                {asset}
              </Link>
            </h3>
            <EndsIn
              endMs={live.endMs}
              nowMs={nowMs}
              short
              delayed={age !== null}
              className="shrink-0 text-body-3"
            />
          </div>
          <p className="text-body-4 text-neutral2 tabular-nums">
            <Parts parts={[cadenceLabel, clock.window(live.startMs, live.endMs), age]} />
          </p>
        </div>
      </header>

      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-heading-3 text-neutral1 tabular-nums">
          {spot !== null ? formatPrice(spot) : MARKETS.noPrice}
        </span>
        {change !== null ? (
          <span className={cn("shrink-0 text-body-3 tabular-nums", change >= 0 ? "text-up" : "text-down")}>
            {formatPercent(change)}
          </span>
        ) : (
          <span className="shrink-0 text-body-4 text-neutral2">{MARKETS.openingPrice}</span>
        )}
      </div>

      <WindowChart
        asset={asset}
        startMs={live.startMs}
        endMs={live.endMs}
        strike={strike}
        variant="spark"
        className="h-16"
        label={MARKETS.seeSeries(asset, cadenceLabel)}
      />

      <SideButtons series={series} stop={blocked} said={said} />
      {/* What the buttons buy means nothing while they can't buy. */}
      {blocked ? null : (
        <p className="text-body-4 text-neutral2 tabular-nums">
          <Parts parts={partsOf(line)} />
        </p>
      )}
    </article>
  );
}

/** The card's shape while the board loads: same height, so nothing jumps. */
export function SeriesCardSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3 rounded-20 border border-surface3 bg-surface1 p-4">
      <div className="flex items-center gap-2.5">
        <span className="size-8 animate-pulse rounded-full bg-surface3" />
        <span className="flex flex-col gap-1.5">
          <span className="h-4 w-20 animate-pulse rounded-full bg-surface3" />
          <span className="h-3 w-24 animate-pulse rounded-full bg-skeleton" />
        </span>
        <span className="ml-auto h-4 w-10 animate-pulse rounded-full bg-skeleton" />
      </div>
      <span className="h-7 w-36 animate-pulse rounded-full bg-surface3" />
      <span className="h-16 animate-pulse rounded-12 bg-skeleton" />
      <div className="grid grid-cols-2 gap-2">
        <span className="h-10 animate-pulse rounded-16 bg-skeleton" />
        <span className="h-10 animate-pulse rounded-16 bg-skeleton" />
      </div>
      <span className="h-3 w-40 animate-pulse rounded-full bg-skeleton" />
    </div>
  );
}
