import type { ReactNode } from "react";
import { cn } from "@/kit/cn";

/** A result stamp: "Up won", "Won", "Lost", "Refunded", in its side's colour (neutral for no winner). */
export function Stamp({ tone, children }: { tone: "up" | "down" | "neutral"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "rounded-8 px-2 py-0.5 font-medium text-button-4 uppercase tracking-wide",
        tone === "up" && "bg-up-secondary text-up",
        tone === "down" && "bg-down-secondary text-down",
        tone === "neutral" && "bg-surface3 text-neutral2",
      )}
    >
      {children}
    </span>
  );
}
