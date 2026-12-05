"use client";

import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { cn } from "./cn";

/** The settings switch: a 60×32 track, 24 px thumb travelling 28 px in 80 ms; ink when on (pink when `branded`). */
export function Switch({
  checked,
  onCheckedChange,
  label,
  branded = false,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  branded?: boolean;
  disabled?: boolean;
}) {
  return (
    <BaseSwitch.Root
      checked={checked}
      onCheckedChange={(next) => onCheckedChange(next)}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "relative inline-flex h-8 w-15 shrink-0 items-center rounded-full bg-neutral3 p-1 transition-colors duration-80 ease-in-out",
        "hover:bg-neutral3-hovered data-disabled:opacity-60",
        branded
          ? "data-checked:bg-accent1 data-checked:hover:bg-accent1-hovered"
          : "data-checked:bg-neutral1",
      )}
    >
      <BaseSwitch.Thumb className="block size-6 rounded-full bg-white shadow-short transition-transform duration-80 ease-in-out data-checked:translate-x-7 dark:bg-surface1" />
    </BaseSwitch.Root>
  );
}
