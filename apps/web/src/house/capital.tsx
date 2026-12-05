"use client";

import type { VaultStatus } from "@kakehiki/core";
import type { UseQueryResult } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { HOUSE } from "@/copy/web";
import { formatUsd } from "@/format";
import { cn } from "@/kit/cn";
import { SpanTabs } from "@/kit/span-tabs";
import { Tooltip } from "@/kit/tooltip";
import { withNow } from "@/portfolio/use-value-history";
import { ValueChange } from "@/portfolio/value-change";
import { ValueChart } from "@/portfolio/value-chart";
import type { HouseAnswer } from "@/server/house";
import { type ValuePoint, valueChange } from "@/wallet/value";
import { dollars, NAV_RANGES, type NavRange } from "./model";

const MONEY_ROWS = ["cash", "reserved", "atStake", "owed", "escrowed", "free", "principal"] as const;
/** The vault is read every few seconds through the live stream; past this its reading is called out as stale. */
const STALE_MS = 2 * 60_000;

/**
 * The House's capital (the vault's NAV: its own money, apart from stakes and what it owes) with how it moved, its line
 * over 1D · 1W · All from the vault's readings, and the vault's amounts under it. The pointer on the line reads that
 * moment's capital in the header.
 */
export function Capital({
  vault,
  house,
  range,
  onRange,
  nowMs,
  className,
}: {
  vault: VaultStatus;
  house: UseQueryResult<HouseAnswer>;
  range: NavRange;
  onRange: (range: NavRange) => void;
  nowMs: number;
  className?: string;
}) {
  const clock = useClock();
  const [hovered, setHovered] = useState<ValuePoint | null>(null);
  const navNow = dollars(vault.nav);
  const points =
    house.data?.range === range || house.isPlaceholderData ? (house.data?.nav?.points ?? []) : [];
  const line = withNow(points, navNow, vault.readAtMs);
  const change = line.length > 1 ? valueChange(line, navNow) : null;
  const first = line[0];
  const last = line.at(-1);
  const stale = nowMs - vault.readAtMs > STALE_MS;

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
            <ValueChange change={change} over={HOUSE.over[range]} />
            <span className={cn("text-body-3 tabular-nums", stale ? "text-warning" : "text-neutral2")}>
              {(stale ? HOUSE.stale : HOUSE.readAt)(clock.ago(vault.readAtMs, nowMs))}
            </span>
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
            className="size-full animate-pulse rounded-16 bg-surface2"
          />
        ) : first && last && line.length > 1 ? (
          <ValueChart
            points={line}
            dim={house.isPlaceholderData}
            onHover={setHovered}
            className="h-full"
            label={HOUSE.chartLabel(HOUSE.over[range], formatUsd(first.usd), formatUsd(last.usd))}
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
            <dd className="text-body-1 text-neutral1 tabular-nums">{formatUsd(dollars(vault[key]))}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function CapitalSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("flex flex-col gap-4", className)}>
      <span className="h-4 w-28 animate-pulse rounded-8 bg-surface2" />
      <span className="h-14 w-56 animate-pulse rounded-16 bg-surface2" />
      <span className="h-44 animate-pulse rounded-16 bg-surface2 md:h-56" />
    </div>
  );
}
