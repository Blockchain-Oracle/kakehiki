"use client";

import { type Condition, condition, type Network } from "@kakehiki/core";
import Link from "next/link";
import { useClock } from "@/clock/use-clock";
import { MARKETS } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Parts, partsOf } from "@/kit/parts";
import { useNetworkSwitch } from "@/shell/network-switch";
import { useShell } from "@/shell/shell-state";
import { AssetLogo } from "./asset-logo";
import type { ChartFace } from "./chart-faces";
import { EndsIn } from "./ends-in";
import { formatPrice, formatSigned, priceAge } from "./format";
import { seriesHref } from "./model";
import type { SeriesNow } from "./series-now";
import { SideButtons } from "./side-buttons";
import { WindowChart } from "./window-chart";

/**
 * The busiest series as a live card at the top of Markets: the round, its price to beat against the live price, the
 * Window chart, and Up and Down with what each pays. A visitor sees how to start under it; a stop shows its reason
 * and, where one exists, its fix.
 */
export function HeroCard({
  series,
  net,
  nowMs,
  blocked,
  line,
  visitor,
  faces,
  stake,
}: {
  series: SeriesNow;
  net: Network;
  nowMs: number;
  blocked: Condition | null;
  line: string;
  visitor: boolean;
  /** The live round's calls, as faces on its line. */
  faces?: readonly ChartFace[];
  /** Passed on to Up and Down, so the ticket opens with this stake already in. */
  stake?: number;
}) {
  const clock = useClock();
  const { asset, cadence, live, spot } = series;
  const strike = live.strike?.price ?? null;
  const delta = spot !== null && strike !== null ? spot - strike : null;
  const age = priceAge(series.spotMs, nowMs);
  const cadenceLabel = MARKETS.cadence[cadence];
  const { requestSwitch } = useNetworkSwitch();
  const { openPanel } = useShell();
  const start = condition("no-account", net);
  const fix =
    blocked?.fix?.kind === "step" && blocked.fix.step === "switch-network" && blocked.fixCopy ? (
      <Button emphasis="secondary" size="small" onClick={() => requestSwitch("testnet")}>
        {blocked.fixCopy}
      </Button>
    ) : blocked?.fix?.kind === "place" && blocked.fixCopy ? (
      <Link href={blocked.fix.href} className="text-center text-button-3 text-accent1-ink hover:underline">
        {blocked.fixCopy}
      </Link>
    ) : null;

  return (
    <section
      aria-labelledby="hero-title"
      className="flex min-w-0 flex-col gap-4 rounded-24 border border-surface3 bg-surface1 p-4 md:p-6"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <AssetLogo asset={asset} className="size-10" />
        <div className="min-w-0">
          <h2 id="hero-title" className="text-subheading-1 text-neutral1">
            <Link href={seriesHref(asset, cadence)} prefetch={false} className="hover:underline">
              {MARKETS.upOrDown(asset)}
            </Link>
          </h2>
          <p className="text-body-3 text-neutral2 tabular-nums">
            {cadenceLabel} · {clock.window(live.startMs, live.endMs)}
          </p>
        </div>
        <span className="ml-auto inline-flex items-center gap-2 rounded-full bg-surface2 px-3 py-1.5 text-body-3">
          <span className={age ? "text-warning-ink" : "text-neutral1"}>
            {age ? MARKETS.delayed : MARKETS.live}
          </span>
          <EndsIn endMs={live.endMs} nowMs={nowMs} delayed={age !== null} />
        </span>
      </header>

      <dl className="grid grid-cols-2 gap-4">
        <div className="min-w-0">
          <dt className="text-body-3 text-neutral2">{MARKETS.priceToBeat}</dt>
          <dd className="truncate text-heading-3 text-neutral1 tabular-nums">
            {strike !== null ? (
              formatPrice(strike)
            ) : (
              <span className="text-neutral3">{MARKETS.openingPrice}</span>
            )}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-body-3 text-neutral2">{MARKETS.livePrice}</dt>
          <dd className="flex flex-wrap items-baseline gap-x-2">
            <span className="truncate text-heading-3 text-neutral1 tabular-nums">
              {spot !== null ? formatPrice(spot) : MARKETS.noPrice}
            </span>
            {delta !== null ? (
              <span className={cn("text-body-3 tabular-nums", delta >= 0 ? "text-up" : "text-down")}>
                {formatSigned(delta, spot ?? delta)}
              </span>
            ) : null}
            {age ? <span className="text-body-3 text-warning-ink tabular-nums">{age}</span> : null}
          </dd>
        </div>
      </dl>

      <WindowChart
        asset={asset}
        startMs={live.startMs}
        endMs={live.endMs}
        strike={strike}
        faces={faces}
        className="h-40"
        label={MARKETS.seeSeries(asset, cadenceLabel)}
      />

      <SideButtons series={series} stop={blocked} size="hero" fix={fix} tour={!stake} stake={stake} />
      {blocked ? null : (
        <p className="text-body-3 text-neutral2 tabular-nums">
          <Parts parts={partsOf(line)} />
        </p>
      )}
      {visitor && !blocked ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-16 bg-surface2 px-4 py-3">
          <p className="text-body-3 text-neutral2">{start.copy}</p>
          <Button variant="branded" size="small" onClick={() => openPanel()}>
            {start.fixCopy}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export function HeroSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-4 rounded-24 border border-surface3 bg-surface1 p-4 md:p-6">
      <div className="flex items-center gap-3">
        <span className="size-10 animate-pulse rounded-full bg-surface3" />
        <span className="flex flex-col gap-1.5">
          <span className="h-5 w-40 animate-pulse rounded-full bg-surface3" />
          <span className="h-3.5 w-28 animate-pulse rounded-full bg-skeleton" />
        </span>
        <span className="ml-auto h-8 w-36 animate-pulse rounded-full bg-skeleton" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <span className="h-12 animate-pulse rounded-12 bg-skeleton" />
        <span className="h-12 animate-pulse rounded-12 bg-skeleton" />
      </div>
      <span className="h-40 animate-pulse rounded-16 bg-skeleton" />
      <div className="grid grid-cols-2 gap-2">
        <span className="h-14 animate-pulse rounded-16 bg-skeleton" />
        <span className="h-14 animate-pulse rounded-16 bg-skeleton" />
      </div>
    </div>
  );
}
