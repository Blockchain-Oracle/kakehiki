import type { ReactNode } from "react";
import { Mark } from "@/components/brand/Logo";

/** A page that stands in for one that can't show: our mark, one line on what happened, and the ways on. */
export function SystemMessage({
  title,
  body,
  actions,
  footnote,
  mark = true,
}: {
  title: string;
  body: string;
  actions: ReactNode;
  footnote?: ReactNode;
  /** Our mark on top; a place's own page leaves it out. */
  mark?: boolean;
}) {
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-var(--nav-height))] max-w-[480px] flex-col items-center justify-center gap-4 px-4 pb-24 text-center">
      {mark ? <Mark size={56} /> : null}
      <h1 className={mark ? "pt-2 text-heading-3" : "text-heading-2"}>{title}</h1>
      <p className="text-body-2 text-neutral2">{body}</p>
      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">{actions}</div>
      {footnote ? <p className="pt-4 font-mono text-body-4 text-neutral2">{footnote}</p> : null}
    </main>
  );
}
