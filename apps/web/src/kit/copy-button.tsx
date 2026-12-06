"use client";

import { Check, Copy } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { cn } from "./cn";

const SHOWN_MS = 1_500;
const LOOKS = {
  /** Beside an ID or address: quiet until hovered. */
  inline: "min-h-8 rounded-8 px-1.5 text-neutral2 hover:text-neutral1",
  /** A button of its own (Copy link): bordered, so it reads as clickable. */
  ghost: "min-h-9 rounded-12 border border-surface3 px-3 text-button-3 text-neutral1",
} as const;

/** Copies `value`; the icon turns into a check and the label reads "Copied" for a moment. */
export function CopyButton({
  value,
  label,
  copiedLabel,
  children,
  look = "inline",
  className,
}: {
  value: string;
  /** What it copies, for screen readers and the tooltip ("Copy account ID"). */
  label: string;
  copiedLabel: string;
  /** Visible text beside the icon; the icon alone without it. */
  children?: ReactNode;
  look?: keyof typeof LOOKS;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      aria-label={copied ? copiedLabel : label}
      title={label}
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => setCopied(true));
      }}
      className={cn(
        "inline-flex items-center gap-1.5 transition-colors hover:bg-surface2 [&_svg]:size-4",
        LOOKS[look],
        className,
      )}
    >
      {children ? <span className="truncate">{copied ? copiedLabel : children}</span> : null}
      {copied ? <Check className="text-success" /> : <Copy />}
    </button>
  );
}
