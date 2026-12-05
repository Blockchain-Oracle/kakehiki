"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useQuery } from "@tanstack/react-query";
import { ChartCandlestick, ChartSpline } from "lucide-react";
import { useState } from "react";
import { MARKETS, SERIES } from "@/copy/web";
import { cn } from "@/kit/cn";
import { BarsChart } from "./bars-chart";
import type { ChartFace } from "./chart-faces";
import { type Bar, HISTORY_INTERVALS, type HistoryInterval, INTERVAL_NAMES } from "./history";
import type { SeriesNow } from "./series-now";
import { WindowChart } from "./window-chart";

type Range = "round" | HistoryInterval;
type Style = "line" | "candles";

/** A round's candles: 10 s in a 5-minute round, 30 s in a 15-minute one, so each shows about 40 of them. */
const ROUND_BUCKET_MS = { "5m": 10_000, "15m": 30_000 } as const;

async function fetchHistory(asset: string, interval: HistoryInterval): Promise<Bar[]> {
  const response = await fetch(`/api/market/history?asset=${asset}&interval=${interval}`);
  if (!response.ok) throw new Error(`history ${response.status}`);
  return ((await response.json()) as { bars: Bar[] }).bars;
}

/**
 * The series page's chart: the live round by default (the Window chart, with the next round sketched after it), or
 * history at 1m · 5m · 1h · 1d, each as a line or candles. History keeps moving with the live seconds, and the price
 * to beat stays drawn across every view.
 */
export function SeriesChart({
  series,
  faces,
  className,
}: {
  series: SeriesNow;
  /** The live round's calls, as faces on the line. */
  faces?: readonly ChartFace[];
  className?: string;
}) {
  const [range, setRange] = useState<Range>("round");
  const [style, setStyle] = useState<Style>("line");
  const history = useQuery({
    queryKey: ["history", series.asset, range],
    queryFn: () => fetchHistory(series.asset, range as HistoryInterval),
    enabled: range !== "round",
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const strike = series.live.strike?.price ?? null;
  const label = MARKETS.seeSeries(series.asset, MARKETS.cadence[series.cadence]);
  const ranges: { value: Range; label: string }[] = [
    { value: "round", label: SERIES.chart.round },
    ...INTERVAL_NAMES.map((value) => ({ value, label: value })),
  ];

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="relative flex-1">
        {range === "round" && style === "line" ? (
          <WindowChart
            asset={series.asset}
            startMs={series.live.startMs}
            endMs={series.live.endMs}
            strike={strike}
            ghost={{ startMs: series.next.startMs, endMs: series.next.endMs }}
            faces={faces}
            className="h-full"
            label={label}
          />
        ) : range === "round" ? (
          <BarsChart
            asset={series.asset}
            source={{
              kind: "round",
              startMs: series.live.startMs,
              endMs: series.live.endMs,
              bucketMs: ROUND_BUCKET_MS[series.cadence],
            }}
            style="candles"
            strike={strike}
            className="h-full"
            label={label}
          />
        ) : history.data ? (
          <BarsChart
            asset={series.asset}
            source={{ kind: "history", bars: history.data, intervalMs: HISTORY_INTERVALS[range] }}
            style={style}
            strike={strike}
            className="h-full"
            label={label}
          />
        ) : history.isError ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 rounded-16 bg-surface2">
            <p className="text-body-3 text-neutral2">{SERIES.chart.failed}</p>
            <button
              type="button"
              onClick={() => void history.refetch()}
              className="text-button-3 text-accent1-ink hover:underline"
            >
              {SERIES.chart.retry}
            </button>
          </div>
        ) : (
          <div
            role="status"
            aria-label={SERIES.chart.loading}
            className="h-full animate-pulse rounded-16 bg-surface2"
          />
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <RadioGroup
          value={range}
          onValueChange={(next) => setRange(next as Range)}
          aria-label={SERIES.chart.range}
          className="flex gap-1"
        >
          {ranges.map((r) => (
            <Radio.Root
              key={r.value}
              value={r.value}
              className={cn(
                "min-h-8 rounded-12 px-3 text-button-4 tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-neutral1",
                "text-neutral2 hover:bg-surface2 hover:text-neutral1 data-checked:bg-surface3 data-checked:text-neutral1",
              )}
            >
              {r.label}
            </Radio.Root>
          ))}
        </RadioGroup>
        <RadioGroup
          value={style}
          onValueChange={(next) => setStyle(next as Style)}
          aria-label={SERIES.chart.style}
          className="flex gap-1 rounded-12 border border-surface3 p-0.5"
        >
          {(
            [
              { value: "line", label: SERIES.chart.line, Icon: ChartSpline },
              { value: "candles", label: SERIES.chart.candles, Icon: ChartCandlestick },
            ] as const
          ).map(({ value, label: name, Icon }) => (
            <Radio.Root
              key={value}
              value={value}
              aria-label={name}
              title={name}
              className={cn(
                "flex size-7 items-center justify-center rounded-8 outline-none focus-visible:outline-2 focus-visible:outline-neutral1 [&_svg]:size-4",
                "text-neutral2 hover:text-neutral1 data-checked:bg-surface3 data-checked:text-neutral1",
              )}
            >
              <Icon aria-hidden />
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>
    </div>
  );
}
