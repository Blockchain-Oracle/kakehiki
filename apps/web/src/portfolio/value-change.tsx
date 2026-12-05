"use client";

import { PORTFOLIO } from "@/copy/web";
import { formatUsd } from "@/format";
import { cn } from "@/kit/cn";
import { useMoney } from "@/settings/use-money";

/**
 * How the total moved: a caret and the amount in the side's colour, the percent beside it, and what span it covers
 * ("today"). Flat reads in grey without a caret; amounts hide with Hide amounts, the percent stays.
 */
export function ValueChange({
  change,
  over,
  className,
}: {
  change: { usd: number; pct: number | null } | null;
  over?: string;
  className?: string;
}) {
  const money = useMoney();
  if (!change) return null;
  const tone = change.usd > 0 ? "up" : change.usd < 0 ? "down" : "flat";
  return (
    <p className={cn("flex flex-wrap items-center gap-x-1.5 text-body-3 tabular-nums", className)}>
      <span
        className={cn(
          "inline-flex items-center gap-1",
          tone === "up" ? "text-up" : tone === "down" ? "text-down" : "text-neutral2",
        )}
      >
        {tone === "flat" ? null : (
          <>
            <svg aria-hidden viewBox="0 0 10 10" className={cn("size-2.5", tone === "down" && "rotate-180")}>
              <path d="M5 1.5 9 8.5H1z" fill="currentColor" />
            </svg>
            <span className="sr-only">{tone === "up" ? PORTFOLIO.rose : PORTFOLIO.fell}</span>
          </>
        )}
        {money(formatUsd(Math.abs(change.usd)))}
        {change.pct === null ? null : <span>({Math.abs(change.pct).toFixed(2)}%)</span>}
      </span>
      {over ? <span className="text-neutral2">{over}</span> : null}
    </p>
  );
}
