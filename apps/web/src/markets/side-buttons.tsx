"use client";

import type { Condition } from "@kakehiki/core";
import Link from "next/link";
import { MARKETS } from "@/copy/web";
import { cn } from "@/kit/cn";
import { formatCents, formatPays } from "./format";
import { seriesHref } from "./model";
import type { SeriesNow } from "./series-now";

type Size = "card" | "hero";

const SIDE = {
  up: "bg-up-secondary text-up hover:bg-up hover:text-on-fill focus-visible:bg-up focus-visible:text-on-fill",
  down: "bg-down-secondary text-down hover:bg-down hover:text-on-fill focus-visible:bg-down focus-visible:text-on-fill",
} as const;

/**
 * Up and Down as they'd buy now: each opens the series with that side chosen on the lane that takes a call. Prices are
 * the contract's own math; while one isn't known the button shows a shimmer, never a made-up 50/50. A stopped series
 * shows the graph's reason in their place, so a disabled button always says why.
 */
export function SideButtons({
  series,
  stop,
  size = "card",
  fix,
  tour = false,
  said = false,
  stake,
}: {
  series: SeriesNow;
  stop: Condition | null;
  size?: Size;
  /** The stop's fix as a control (the hero offers it; cards only say why). */
  fix?: React.ReactNode;
  /** The first-run tour's "Call a round" points here, only while the buttons take a call. */
  tour?: boolean;
  /** The stop is said in full nearby (the hero above the cards): a short line in its place. */
  said?: boolean;
  /** A stake in dollars the ticket opens with (the landing's card: a $1 call ready to review). */
  stake?: number;
}) {
  if (stop) {
    return (
      <div data-tour-slot={tour ? "call" : undefined} className="relative z-1 flex flex-col gap-2">
        <p
          role={said ? undefined : "status"}
          className={cn(
            "flex items-center justify-center rounded-16 bg-surface2 px-3 text-center text-neutral2",
            size === "hero" ? "min-h-14 text-body-3" : "min-h-10 text-body-4",
          )}
        >
          {said ? MARKETS.stopSaidAbove : stop.copy}
        </p>
        {fix}
      </div>
    );
  }
  const href = (side: "up" | "down") =>
    `${seriesHref(series.asset, series.cadence)}?side=${side}&round=${series.lane.lane}${stake ? `&usd=${stake}` : ""}`;
  const sides = [
    { side: "up" as const, label: MARKETS.up, quote: series.quote?.up ?? null },
    { side: "down" as const, label: MARKETS.down, quote: series.quote?.down ?? null },
  ];
  return (
    <div
      data-tour={tour ? "call" : undefined}
      data-tour-slot={tour ? "call" : undefined}
      className="relative z-1 grid grid-cols-2 gap-2 rounded-20"
    >
      {sides.map(({ side, label, quote }) => (
        <Link
          key={side}
          href={href(side)}
          prefetch={false}
          className={cn(
            "flex select-none items-center justify-center gap-1.5 rounded-16 font-medium tabular-nums outline-none",
            "transition-[transform,background-color,color] duration-100 ease-fast active:scale-[0.98]",
            size === "hero" ? "min-h-14 flex-col gap-0 text-button-1" : "min-h-10 text-button-3",
            SIDE[side],
          )}
        >
          <span className="inline-flex items-center gap-1.5">
            {label}
            {quote ? (
              <span>{formatCents(quote.price)}</span>
            ) : (
              <span aria-hidden className="h-3.5 w-7 animate-pulse rounded-full bg-current opacity-20" />
            )}
          </span>
          {size === "hero" && quote ? (
            <span className="text-body-4 opacity-80">{MARKETS.pays(formatPays(quote.pays))}</span>
          ) : null}
        </Link>
      ))}
    </div>
  );
}
