"use client";

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/kit/cn";

/** The pieces every Settings page is built from: a titled section, a labelled row, and a row that opens a page. */
export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="not-last:mb-5">
      {title ? <h3 className="pb-2 text-body-3 text-neutral2">{title}</h3> : null}
      <div className="flex flex-col gap-1">{children}</div>
    </section>
  );
}

export function Row({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-12 items-center justify-between gap-4", className)}>
      <div className="min-w-0">
        <p className="text-body-2 text-neutral1">{label}</p>
        {hint ? <p className="text-body-4 text-neutral2">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function LinkRow({ label, value, onClick }: { label: string; value?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-12 px-2 text-left hover:bg-surface2"
    >
      <span className="text-body-2 text-neutral1">{label}</span>
      <span className="flex items-center gap-1 text-body-2 text-neutral2 [&_svg]:size-5">
        {value}
        <ChevronRight />
      </span>
    </button>
  );
}

/** A quiet line of explanation under a section (what a setting follows, how to unblock it). */
export function Note({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warning" }) {
  return (
    <p
      className={cn(
        "rounded-12 px-3 py-2 text-body-4",
        tone === "warning" ? "bg-warning-secondary text-warning-ink" : "bg-surface2 text-neutral2",
      )}
    >
      {children}
    </p>
  );
}
