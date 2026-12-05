"use client";

import { Check, Copy } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { cn } from "./cn";

const SHOWN_MS = 1_500;

/** Copies `value`; the icon turns into a check and the label reads "Copied" for a moment. */
export function CopyButton({
  value,
  label,
  copiedLabel,
  children,
  className,
}: {
  value: string;
  /** What it copies, for screen readers and the tooltip ("Copy account ID"). */
  label: string;
  copiedLabel: string;
  /** Visible text beside the icon; the icon alone without it. */
  children?: ReactNode;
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
        "inline-flex min-h-8 items-center gap-1.5 rounded-8 px-1.5 text-neutral2 transition-colors hover:bg-surface2 hover:text-neutral1 [&_svg]:size-4",
        className,
      )}
    >
      {children ? <span className="truncate">{copied ? copiedLabel : children}</span> : null}
      {copied ? <Check className="text-success" /> : <Copy />}
    </button>
  );
}
