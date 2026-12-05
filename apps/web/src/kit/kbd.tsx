import type { ReactNode } from "react";

/** A keyboard key hint: 20 px square, radius 4, at 60% so it reads as a hint, not a control. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex size-5 items-center justify-center rounded-4 bg-surface3 font-sans text-button-4 text-neutral1 opacity-60">
      {children}
    </kbd>
  );
}
