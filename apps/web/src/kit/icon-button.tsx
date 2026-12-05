import type { ComponentProps } from "react";
import { cn } from "./cn";

/**
 * A round icon button, transparent until hovered and always labelled, since it has no text. `nav`: 40 px with a 24 px
 * icon (48 px on phones, for the thumb). `small`: 32 px with a 20 px icon, for a panel's gear, back and close.
 */
export type IconButtonSize = "nav" | "small";

const SIZES: Record<IconButtonSize, string> = {
  nav: "size-12 md:size-10 [&_svg]:size-6",
  small: "size-8 [&_svg]:size-5",
};

export function iconButtonClass(size: IconButtonSize = "nav"): string {
  return cn(
    "relative inline-flex shrink-0 items-center justify-center rounded-full text-neutral2",
    "transition-[transform,background-color] duration-100 ease-fast hover:bg-surface1-hovered hover:text-neutral1",
    "active:scale-[0.98] data-popup-open:bg-surface2 data-popup-open:text-neutral1 dark:hover:bg-surface2",
    SIZES[size],
  );
}

export function IconButton({
  label,
  size = "nav",
  className,
  children,
  type = "button",
  ...rest
}: ComponentProps<"button"> & { label: string; size?: IconButtonSize }) {
  return (
    <button type={type} aria-label={label} className={cn(iconButtonClass(size), className)} {...rest}>
      {children}
    </button>
  );
}
