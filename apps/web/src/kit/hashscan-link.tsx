import type { ReactNode } from "react";
import { cn } from "./cn";

/** HashScan's own mark (its brand kit's light mark, turned white in the dark theme). */
export function HashscanMark({ className }: { className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: a 32 px static SVG; next/image adds nothing here
    <img
      src="/logos/hashscan.svg"
      alt=""
      aria-hidden
      className={cn("size-3.5 shrink-0 dark:invert", className)}
    />
  );
}

/**
 * A link out to HashScan with HashScan's mark before it, opening in a new tab. The words say what it opens: "Settle
 * transaction", "0.0.11736076", "#385 on HCS". `quiet` draws the words in the text colour, for tables where every row
 * has one and a column of accent would shout; the accent comes back on hover.
 */
export function HashscanLink({
  href,
  children,
  label,
  quiet = false,
  wrap = false,
  className,
}: {
  href: string;
  children: ReactNode;
  /** The whole link's name for screen readers, when its words alone don't say it's HashScan. */
  label?: string;
  quiet?: boolean;
  /** A label that must stay whole (a topic and its message number): it wraps rather than ending in an ellipsis. */
  wrap?: boolean;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      aria-label={label}
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 underline-offset-2 hover:underline",
        quiet ? "text-neutral1 hover:text-accent1-ink" : "text-accent1-ink",
        className,
      )}
    >
      <HashscanMark />
      <span className={wrap ? "min-w-0" : "truncate"}>{children}</span>
    </a>
  );
}
