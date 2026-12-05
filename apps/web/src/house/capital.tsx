"use client";

import type { Network, VaultStatus } from "@kakehiki/core";
import type { UseQueryResult } from "@tanstack/react-query";
import { Info, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { HOUSE, SYSTEM } from "@/copy/web";
import { formatUsd } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { SpanTabs } from "@/kit/span-tabs";
import { Tooltip } from "@/kit/tooltip";
import { useOnline } from "@/live/online";
import { withNow } from "@/portfolio/use-value-history";
import { ValueChange } from "@/portfolio/value-change";
import { ValueChart } from "@/portfolio/value-chart";
import type { HouseAnswer } from "@/server/house";
import { hashscanAt } from "@/wallet/sign";
import { type ValuePoint, valueChange } from "@/wallet/value";
import { dollars, NAV_RANGES, type NavRange, overLabel } from "./model";

const MONEY_ROWS = ["cash", "reserved", "atStake", "owed", "escrowed", "free", "principal"] as const;
/** The vault is read every few seconds through the live stream; past this its reading is called out as stale. */
const STALE_MS = 2 * 60_000;

/**
 * The House's capital (the vault's NAV: its own money, apart from stakes and what it owes) with how it moved, its line
 * over 1D · 1W · All from the vault's readings, and the vault's amounts under it. The pointer on the line reads that
 * moment's capital in the header.
 */
export function Capital({
  net,
  vault,
  house,
  range,
  onRange,
  nowMs,
  onRetry,
  className,
}: {
  net: Network;
  vault: VaultStatus;
  house: UseQueryResult<HouseAnswer>;
  range: NavRange;
  onRange: (range: NavRange) => void;
  nowMs: number;
  /** Read the vault again, when its reading has gone stale. */
  onRetry: () => void;
  className?: string;
}) {
  const clock = useClock();
  const online = useOnline();
  const [hovered, setHovered] = useState<ValuePoint | null>(null);
  const navNow = dollars(vault.nav);
  const points =
    house.data?.range === range || house.isPlaceholderData ? (house.data?.nav?.points ?? []) : [];
  const line = withNow(points, navNow, vault.readAtMs);
  const change = line.length > 1 ? valueChange(line, navNow) : null;
  const first = line[0];
  const last = line.at(-1);
  const over = overLabel(range, first?.ms ?? null, vault.readAtMs, clock);
  // Offline, the last reading is all there is: it reads as stale at once, its age counting from then.
  const stale = !online || nowMs - vault.readAtMs > STALE_MS;
  const deposits = house.data?.deposits ?? null;
  const seed = deposits?.length === 1 ? deposits[0] : null;

  return (
    <section aria-labelledby="house-capital" className={cn("flex flex-col gap-4", className)}>
      <div>
        <h2 id="house-capital" className="flex items-center gap-1 text-body-3 text-neutral2">
          {HOUSE.capital}
          <Tooltip content={HOUSE.capitalHelp}>
            <button
              type="button"
              aria-label={HOUSE.capitalHelpLabel}
              className="rounded-full text-neutral2 outline-none hover:text-neutral1 focus-visible:text-neutral1"
            >
              <Info aria-hidden className="size-3.5" />
            </button>
          </Tooltip>
        </h2>
        <p className="text-heading-1 text-neutral1 tabular-nums">{formatUsd(hovered?.usd ?? navNow)}</p>
        {hovered ? (
          <p className="text-body-3 text-neutral2 tabular-nums">{clock.dateTime(hovered.ms)}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3">
            <ValueChange change={change} over={over} />
            <span className={cn("text-body-3 tabular-nums", stale ? "text-warning-ink" : "text-neutral2")}>
              {stale
                ? HOUSE.stale(clock.clock(vault.readAtMs))
                : HOUSE.readAt(clock.ago(vault.readAtMs, nowMs))}
            </span>
            {stale && online ? (
              <Button size="xsmall" emphasis="secondary" onClick={onRetry}>
                <RefreshCw aria-hidden />
                {SYSTEM.retry}
              </Button>
            ) : null}
          </div>
        )}
      </div>

      <div className="h-44 md:h-56">
        {(house.isError || house.data?.nav === null) && line.length < 2 ? (
          <button
            type="button"
            onClick={() => void house.refetch()}
            className="flex size-full items-center justify-center rounded-16 bg-surface2 text-body-3 text-critical"
          >
            {HOUSE.chartFailed}
          </button>
        ) : house.data === undefined ? (
          <div
            role="status"
            aria-label={HOUSE.capital}
            className="size-full animate-pulse rounded-16 bg-skeleton"
          />
        ) : first && last && line.length > 1 ? (
          <ValueChart
            points={line}
            dim={house.isPlaceholderData}
            onHover={setHovered}
            className="h-full"
            label={HOUSE.chartLabel(over, formatUsd(first.usd), formatUsd(last.usd))}
          />
        ) : (
          <p className="flex size-full items-center justify-center rounded-16 border border-dashed border-surface3 px-6 text-center text-body-3 text-neutral2">
            {HOUSE.chartYoung}
          </p>
        )}
      </div>
      <SpanTabs
        value={range}
        onValueChange={(next) => {
          setHovered(null);
          onRange(next);
        }}
        options={NAV_RANGES.map((value) => ({ value, label: HOUSE.ranges[value] }))}
        label={HOUSE.rangeLabel}
      />

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-surface3 pt-5 sm:grid-cols-4">
        {MONEY_ROWS.map((key) => (
          <div key={key} className="flex flex-col justify-between gap-0.5">
            <dt className="text-body-4 text-neutral2">{HOUSE.money[key]}</dt>
            <dd className="text-body-1 text-neutral1 tabular-nums">
              {key === "principal" && seed ? (
                // The seed is a deposit on chain: its amount opens it, as "Seeded with" does in Safety checks.
                <HashscanLink href={hashscanAt(net, seed.consensus)} quiet className="inline-flex">
                  {formatUsd(dollars(vault[key]))}
                </HashscanLink>
              ) : (
                formatUsd(dollars(vault[key]))
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function CapitalSkeleton({ className }: { className?: string }) {
  // The capital's own shape: its label, amount and change, the chart, the range row and the vault's amounts.
  return (
    <div aria-hidden className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-col gap-2">
        <span className="h-4 w-28 animate-pulse rounded-8 bg-skeleton" />
        <span className="h-12 w-56 animate-pulse rounded-16 bg-skeleton" />
        <span className="h-4 w-44 animate-pulse rounded-8 bg-skeleton" />
      </div>
      <span className="h-44 animate-pulse rounded-16 bg-skeleton md:h-56" />
      <div className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-8 w-11 animate-pulse rounded-12 bg-skeleton" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-surface3 pt-5 sm:grid-cols-4">
        {MONEY_ROWS.map((key) => (
          <span key={key} className="flex flex-col gap-1.5">
            <span className="h-3 w-16 animate-pulse rounded-8 bg-skeleton" />
            <span className="h-5 w-20 animate-pulse rounded-8 bg-skeleton" />
          </span>
        ))}
      </div>
    </div>
  );
}
