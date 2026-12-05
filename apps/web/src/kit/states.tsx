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
  return (
    <div role="status" aria-busy className={cn("flex flex-col gap-2", className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders, never reordered
        <span key={i} className="h-10 animate-pulse rounded-12 bg-skeleton" />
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
  className,
}: {
  text: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn("flex items-center justify-between gap-3 rounded-16 bg-surface2 p-4", className)}
    >
      <p className="text-body-3 text-neutral1">{text}</p>
      <Button size="xsmall" emphasis="secondary" onClick={onRetry}>
        <RefreshCw aria-hidden />
        {SYSTEM.retry}
      </Button>
    </div>
  );
}
