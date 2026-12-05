import { RefreshCw } from "lucide-react";
import { SYSTEM } from "@/copy/web";
import { Button } from "./button";
import { cn } from "./cn";

/**
 * A list's three quiet states, the same in every tab: rows pulsing while it loads, a note when it has nothing, and a
 * line with Retry when it couldn't load.
 */
export function RowsSkeleton({
  label,
  count = 5,
  className,
}: {
  label: string;
  count?: number;
  className?: string;
}) {
  // Shaped like the rows it stands for (a mark, a name with a line under it on phones, an amount), about their
  // height at each width, so the list doesn't jump when they arrive.
  return (
    <div role="status" aria-busy className={cn("flex flex-col", className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders, never reordered
          key={i}
          className="flex items-center gap-3 border-surface3 border-t py-3 first:border-t-0 lg:py-3.5"
        >
          <span className="size-5 shrink-0 animate-pulse rounded-full bg-skeleton" />
          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="h-3.5 w-40 max-w-full animate-pulse rounded-8 bg-skeleton" />
            <span className="h-3 w-24 animate-pulse rounded-8 bg-skeleton lg:hidden" />
          </span>
          <span className="h-3.5 w-14 shrink-0 animate-pulse rounded-8 bg-skeleton" />
        </div>
      ))}
    </div>
  );
}

export function EmptyNote({ title, body, className }: { title: string; body?: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1 rounded-16 bg-surface2 p-4", className)}>
      <p className="text-body-3 text-neutral1">{title}</p>
      {body ? <p className="text-body-4 text-neutral2">{body}</p> : null}
    </div>
  );
}

export function RetryNote({
  text,
  onRetry,
  fill,
  className,
}: {
  text: string;
  onRetry: () => void;
  /** Fills the box it stands in for (a chart's), its words over the button. */
  fill?: boolean;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex gap-3 rounded-16 bg-surface2 p-4",
        fill ? "size-full flex-col items-center justify-center text-center" : "items-center justify-between",
        className,
      )}
    >
      <p className="text-body-3 text-neutral1">{text}</p>
      <Button size="xsmall" emphasis="secondary" onClick={onRetry}>
        <RefreshCw aria-hidden />
        {SYSTEM.retry}
      </Button>
    </div>
  );
}
