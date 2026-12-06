import { SERIES } from "@/copy/web";
import { cn } from "@/kit/cn";
import { formatSigned } from "./format";

/**
 * Under the price to beat: what the side that's behind needs ("Up needs +$69.14"), in the colour of the side it
 * names, never the leader's; a tie stays grey. The series page and every hero card draw the same line.
 */
export function NeedsLine({ strike, spot }: { strike: number | null; spot: number | null }) {
  if (strike === null || spot === null) return null;
  const delta = spot - strike;
  const needs =
    delta < 0
      ? SERIES.upNeeds(formatSigned(-delta, strike))
      : delta > 0
        ? SERIES.downNeeds(formatSigned(-delta, strike))
        : SERIES.tied;
  return (
    <dd
      className={cn(
        "text-body-3 tabular-nums",
        !delta ? "text-neutral2" : delta < 0 ? "text-up" : "text-down",
      )}
    >
      {needs}
    </dd>
  );
}
