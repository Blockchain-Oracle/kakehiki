"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { ReactNode } from "react";
import { cn } from "./cn";

/**
 * A segmented control: equal options on a 4 px track, one `surface3` pill sliding to the chosen one in 100 ms.
 * A radio group underneath, so arrow keys move the choice and a screen reader hears "1 of 3".
 */
export function Segmented<V extends string>({
  value,
  onValueChange,
  options,
  label,
}: {
  value: V;
  onValueChange: (value: V) => void;
  /** `count`: a number after the label (calls, items), left out when zero. */
  options: readonly { value: V; label: string; icon?: ReactNode; count?: number }[];
  label: string;
}) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  return (
    <RadioGroup
      value={value}
      onValueChange={(next) => onValueChange(next as V)}
      aria-label={label}
      className="relative grid rounded-20 border border-surface3 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 rounded-16 bg-surface3 transition-transform duration-100 ease-fast"
        style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          className={cn(
            "relative z-1 inline-flex min-h-7 items-center justify-center gap-1.5 rounded-16 px-3 text-button-4 text-neutral2 outline-none",
            "hover:text-neutral1 data-checked:text-neutral1 focus-visible:outline-2 focus-visible:outline-neutral1",
          )}
        >
          {option.icon}
          {option.label}
          {option.count ? <span className="text-neutral3 tabular-nums">{option.count}</span> : null}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
