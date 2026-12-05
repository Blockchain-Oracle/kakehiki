import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

/**
 * Buttons: two primary colours, as the look uses them. Ink (`default`) for neutral actions; pink (`branded`) for
 * Get started, Review and the money action. Every variant keeps a 1 px border so heights match; a press scales to
 * 0.98 in 100 ms; colours never animate. Disabled and loading look the same.
 */
export type ButtonVariant = "default" | "branded" | "critical" | "warning";
export type ButtonEmphasis = "primary" | "secondary" | "tertiary" | "text";
export type ButtonSize = "xxsmall" | "xsmall" | "small" | "medium" | "large";

const SIZES: Record<ButtonSize, string> = {
  xxsmall: "gap-1 rounded-12 px-1.5 py-1.5 text-button-4 [&_svg]:size-3.5",
  xsmall: "gap-1 rounded-12 px-3 py-2 text-button-4 [&_svg]:size-4",
  small: "gap-2 rounded-12 px-3 py-2 text-button-3 [&_svg]:size-4",
  medium: "gap-2 rounded-16 px-4 py-3 text-button-2 [&_svg]:size-5",
  large: "gap-3 rounded-20 px-5 py-4 text-button-1 [&_svg]:size-5",
};

const LOOKS: Record<`${ButtonVariant}-${ButtonEmphasis}`, string> = {
  "default-primary": "bg-neutral1 text-surface1 hover:bg-neutral1-hovered",
  "default-secondary": "bg-surface3 text-neutral1 hover:bg-surface3-hovered",
  "default-tertiary": "border-surface3 text-neutral1 hover:bg-surface1-hovered hover:border-surface3-hovered",
  "default-text": "text-neutral1 hover:bg-surface2",
  "branded-primary": "bg-accent1 text-white hover:bg-accent1-hovered",
  "branded-secondary": "bg-accent2 text-accent1-ink hover:bg-accent2-hovered",
  "branded-tertiary": "border-surface3 text-accent1-ink hover:bg-accent2",
  "branded-text": "text-accent1-ink hover:bg-accent2",
  "critical-primary": "bg-critical text-on-fill hover:bg-critical-hovered",
  "critical-secondary": "bg-critical-secondary text-critical hover:bg-critical-secondary-hovered",
  "critical-tertiary": "border-surface3 text-critical hover:bg-critical-secondary",
  "critical-text": "text-critical hover:bg-critical-secondary",
  "warning-primary": "bg-warning text-surface1",
  "warning-secondary": "bg-warning-secondary text-warning-ink",
  "warning-tertiary": "border-surface3 text-warning-ink",
  "warning-text": "text-warning-ink",
};

export interface ButtonStyle {
  variant?: ButtonVariant;
  emphasis?: ButtonEmphasis;
  size?: ButtonSize;
  /** Grows to fill its row (a full-width call to action). */
  fill?: boolean;
}

export function buttonClass({
  variant = "default",
  emphasis = "primary",
  size = "medium",
  fill = false,
}: ButtonStyle = {}): string {
  return cn(
    "relative inline-flex select-none items-center justify-center whitespace-nowrap border border-transparent font-medium",
    "transition-[transform,filter] duration-100 ease-fast active:scale-[0.98]",
    "focus-visible:scale-[0.98] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-neutral3",
    "disabled:pointer-events-none disabled:border-transparent disabled:bg-surface2 disabled:text-neutral2",
    "aria-disabled:pointer-events-none aria-disabled:bg-surface2 aria-disabled:text-neutral2",
    SIZES[size],
    LOOKS[`${variant}-${emphasis}`],
    fill && "w-full",
  );
}

function Spinner() {
  return (
    <span
      aria-hidden
      className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent opacity-80"
    />
  );
}

export function Button({
  variant,
  emphasis,
  size,
  fill,
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonStyle & ComponentProps<"button"> & { loading?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonClass({ variant, emphasis, size, fill }), className)}
      {...rest}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** A link that looks like a button: for a call to action that opens a page. */
export function ButtonLink({
  variant,
  emphasis,
  size,
  fill,
  className,
  children,
  ...rest
}: ButtonStyle & ComponentProps<typeof Link> & { children: ReactNode }) {
  return (
    <Link className={cn(buttonClass({ variant, emphasis, size, fill }), className)} {...rest}>
      {children}
    </Link>
  );
}
