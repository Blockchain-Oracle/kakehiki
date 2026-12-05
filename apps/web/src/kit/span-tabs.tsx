"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "./cn";

/**
 * A chart's span (Round · 1m · 5m · 1h · 1d on a series, 1D · 1W · All in Portfolio): quiet labels, the chosen one on
 * a `surface3` pill. A radio group underneath, so arrow keys move the choice.
 */
export function SpanTabs<V extends string>({
  value,
  onValueChange,
  options,
  label,
  className,
}: {
  value: V;
  onValueChange: (value: V) => void;
  options: readonly { value: V; label: string }[];
  label: string;
  className?: string;
}) {
  return (
    <RadioGroup
      value={value}
      onValueChange={(next) => onValueChange(next as V)}
      aria-label={label}
      className={cn("flex gap-1", className)}
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          className={cn(
            "inline-flex min-h-8 items-center justify-center rounded-12 px-3 text-button-4 tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-neutral1",
            "text-neutral2 hover:bg-surface2 hover:text-neutral1 data-checked:bg-surface3 data-checked:text-neutral1",
          )}
        >
          {option.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
