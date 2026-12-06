"use client";

/** The Create agent stepper's small form pieces, shared by every kind's steps. */
import { Check } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { CREATE, ENFORCER } from "@/copy/agents";
import { cn } from "@/kit/cn";

export function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="text-body-2 text-neutral1">
        {label}
      </label>
      {children}
      {hint ? <div className="text-body-4 text-neutral2">{hint}</div> : null}
    </div>
  );
}

export const INPUT =
  "w-full rounded-16 border border-surface3 bg-surface1 px-4 py-3 text-body-1 text-neutral1 outline-none placeholder:text-neutral3 focus:border-accent1";

export function Toggle({
  on,
  onChange,
  children,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-2 text-button-3 transition-colors",
        on
          ? "border-accent1 bg-accent2 text-accent1-ink"
          : "border-surface3 text-neutral2 hover:text-neutral1",
      )}
    >
      {children}
      {on ? <Check aria-hidden className="size-4" /> : null}
    </button>
  );
}

export function MoneyInput({
  id,
  value,
  onChange,
  max,
}: {
  id: string;
  value: number;
  onChange: (value: number) => void;
  max: number;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText((t) => (Number(t) === value ? t : String(value))), [value]);
  return (
    <div className="flex items-center rounded-16 border border-surface3 bg-surface1 px-4 focus-within:border-accent1">
      <span className="text-body-1 text-neutral2">$</span>
      <input
        id={id}
        inputMode="decimal"
        className="w-full bg-transparent px-1 py-3 text-body-1 text-neutral1 tabular-nums outline-none"
        value={text}
        onChange={(e) => {
          const next = e.target.value.replace(/[^0-9.]/g, "");
          setText(next);
          const n = Number(next);
          if (Number.isFinite(n) && n > 0) onChange(Math.min(n, max));
        }}
      />
    </div>
  );
}

export function Enforcer({ who }: { who: (keyof typeof ENFORCER)[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {CREATE.limits.enforcedBy}
      {who.map((w) => (
        <span key={w} className="rounded-8 bg-surface2 px-1.5 py-0.5 text-button-4 text-neutral1">
          {ENFORCER[w]}
        </span>
      ))}
    </span>
  );
}
