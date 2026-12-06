import { MARKETS } from "@/copy/web";
import { cn } from "@/kit/cn";
import { formatCountdown } from "./format";

/** How long the live round has left, with a pulsing dot; red in its last minute, amber and still while prices lag. */
export function EndsIn({
  endMs,
  nowMs,
  short = false,
  delayed = false,
  className,
}: {
  endMs: number;
  nowMs: number;
  /** "2:14" alone, for a card's corner. */
  short?: boolean;
  /** The live price is older than it should be: the dot stops saying "live". */
  delayed?: boolean;
  className?: string;
}) {
  const left = endMs - nowMs;
  const urgent = left < 60_000;
  const dot = delayed ? "bg-warning" : urgent ? "bg-critical" : "bg-up";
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
        {delayed ? null : (
          <span className={cn("absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping", dot)} />
        )}
        <span className={cn("relative inline-flex size-2 rounded-full", dot)} />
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
