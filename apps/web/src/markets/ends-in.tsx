import { MARKETS } from "@/copy/web";
import { cn } from "@/kit/cn";
import { formatCountdown } from "./format";

/** How long the live round has left, with a pulsing dot; red in its last minute. */
export function EndsIn({
  endMs,
  nowMs,
  short = false,
  className,
}: {
  endMs: number;
  nowMs: number;
  /** "2:14" alone, for a card's corner. */
  short?: boolean;
  className?: string;
}) {
  const left = endMs - nowMs;
  const urgent = left < 60_000;
  const time = formatCountdown(left);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums",
        urgent ? "text-critical" : "text-neutral2",
        className,
      )}
    >
      <span aria-hidden className="relative inline-flex size-2">
        <span
          className={cn(
            "absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping",
            urgent ? "bg-critical" : "bg-up",
          )}
        />
        <span className={cn("relative inline-flex size-2 rounded-full", urgent ? "bg-critical" : "bg-up")} />
      </span>
      {short ? (
        <>
          <span className="sr-only">{MARKETS.endsIn(time)}</span>
          <span aria-hidden>{time}</span>
        </>
      ) : (
        MARKETS.endsIn(time)
      )}
    </span>
  );
}
