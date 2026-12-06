"use client";

import { NETWORK_NAMES, type Network } from "@kakehiki/core";
import { PlayCircle } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useClock } from "@/clock/use-clock";
import { DEMO, DEMO_FILM } from "@/copy/demo";
import { CONNECT } from "@/copy/web";
import { Button, ButtonLink } from "@/kit/button";
import { HashscanLink } from "@/kit/hashscan-link";
import { useNow } from "@/live/clock";
import type { DemoRow, DemoSection } from "@/server/demo";
import { useDeviceSettings } from "@/settings/store";
import { useShell } from "@/shell/shell-state";
import { useConnections } from "@/wallet/active-account";
import { chooseTestAccount } from "@/wallet/connect";

/**
 * /demo: what to try first, then every feature as a section with its newest real transactions on Hedera, each
 * row one thing (a round, a call, a decision) carrying every transaction it made. Reference: a catalog page of
 * stacked sections, each a heading, one line and a full-width table (DESIGN.md, Demo).
 */
export function DemoPage({
  net,
  sections,
  nowMs,
}: {
  net: Network;
  sections: DemoSection[] | null;
  nowMs: number;
}) {
  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-4">
        <span className="text-button-3 text-accent1-ink">{DEMO.eyebrow}</span>
        <h1 className="max-w-[760px] text-heading-2 text-neutral1">{DEMO.title}</h1>
        <p className="max-w-[720px] text-body-1 text-neutral2">{DEMO.lead}</p>
        <TryIt />
        <span className="inline-flex items-center gap-2 text-body-3 text-neutral2">
          <span aria-hidden className="size-2 rounded-full bg-success" />
          {DEMO.network(NETWORK_NAMES[net])}
        </span>
      </header>

      {DEMO_FILM ? (
        <section aria-label={DEMO.film.title} className="flex flex-col gap-3">
          <div className="aspect-video overflow-hidden rounded-20 border border-surface3 bg-surface2">
            <iframe
              src={DEMO_FILM.url}
              title={DEMO.film.title}
              className="size-full"
              allow="fullscreen; picture-in-picture"
              allowFullScreen
            />
          </div>
          <a
            href={DEMO_FILM.transcript}
            className="inline-flex items-center gap-1.5 text-button-3 text-accent1-ink"
          >
            <PlayCircle aria-hidden className="size-4" />
            {DEMO.film.transcript}
          </a>
        </section>
      ) : null}

      {sections === null ? (
        <p className="rounded-20 border border-surface3 p-6 text-body-2 text-neutral2">
          {DEMO.notDeployed(NETWORK_NAMES[net])}
        </p>
      ) : (
        <>
          <nav aria-label={DEMO.jump} className="flex flex-wrap gap-2">
            {sections.map((s) => (
              <a
                key={s.id}
                href={`#${s.id}`}
                className="rounded-full border border-surface3 px-3 py-1.5 text-button-4 text-neutral1 hover:bg-surface2"
              >
                {DEMO.sections[s.id].title}
                {s.total ? (
                  <span className="text-neutral2 tabular-nums"> · {s.total.toLocaleString("en-US")}</span>
                ) : null}
              </a>
            ))}
          </nav>
          {sections.map((s) => (
            <Section key={s.id} section={s} nowMs={nowMs} />
          ))}
        </>
      )}
    </div>
  );
}

/** Try it yourself: the test account (Testnet), or straight back into it when this browser already has one. */
function TryIt() {
  const { setTestAccountOpen } = useShell();
  const { network } = useDeviceSettings();
  const { all } = useConnections();
  const hasTest = all.some((a) => a.source === "test");
  const testnet = network === "testnet";
  const start = () => {
    if (chooseTestAccount()) {
      toast(CONNECT.switched(CONNECT.testAccountName));
      return;
    }
    setTestAccountOpen(true);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {testnet && !hasTest ? (
          <Button variant="branded" onClick={start}>
            {DEMO.try}
          </Button>
        ) : null}
        <ButtonLink
          href="/markets"
          emphasis={testnet && !hasTest ? "secondary" : "primary"}
          variant="branded"
        >
          {DEMO.open}
        </ButtonLink>
      </div>
      <p className="text-body-4 text-neutral2">
        {testnet ? (hasTest ? null : DEMO.tryHint) : DEMO.tryTestnetOnly}
      </p>
    </div>
  );
}

function Section({ section, nowMs }: { section: DemoSection; nowMs: number }) {
  const copy = DEMO.sections[section.id];
  return (
    <section
      id={section.id}
      aria-labelledby={`${section.id}-title`}
      className="flex scroll-mt-24 flex-col gap-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h2 id={`${section.id}-title`} className="text-heading-3 text-neutral1">
          {copy.title}
        </h2>
        {section.total !== null && section.total > 0 ? (
          <span className="text-body-3 text-neutral2 tabular-nums">{DEMO.total(section.total)}</span>
        ) : null}
      </div>
      <p className="max-w-[760px] text-body-2 text-neutral2">{copy.sub}</p>
      {section.on.length > 0 ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-body-4">
          {section.on.map((l) => (
            <HashscanLink key={l.href} href={l.href}>
              {l.label}
            </HashscanLink>
          ))}
        </div>
      ) : null}
      <div className="overflow-hidden rounded-20 border border-surface3">
        <div className="hidden grid-cols-[minmax(0,1fr)_120px_minmax(0,300px)] gap-4 border-surface3 border-b bg-surface2 px-4 py-2.5 text-body-4 text-neutral2 md:grid">
          <span>{DEMO.cols.what}</span>
          <span>{DEMO.cols.when}</span>
          <span>{DEMO.cols.hedera}</span>
        </div>
        {section.failed ? (
          <p className="px-4 py-4 text-body-3 text-neutral2">{DEMO.failed}</p>
        ) : section.rows.length === 0 ? (
          <p className="px-4 py-4 text-body-3 text-neutral2">{DEMO.none}</p>
        ) : (
          <ul>
            {section.rows.map((row) => (
              <Row key={row.key} row={row} nowMs={nowMs} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Row({ row, nowMs }: { row: DemoRow; nowMs: number }) {
  const clock = useClock();
  const now = useNow(nowMs);
  return (
    <li className="grid gap-x-4 gap-y-1.5 border-surface3 border-t px-4 py-3 first:border-t-0 md:grid-cols-[minmax(0,1fr)_120px_minmax(0,300px)] md:items-center">
      <div className="flex min-w-0 flex-col gap-0.5">
        {row.open ? (
          <Link href={row.open} className="text-body-2 text-neutral1 hover:underline">
            {row.title}
          </Link>
        ) : (
          <span className="text-body-2 text-neutral1">{row.title}</span>
        )}
        {row.detail ? <span className="line-clamp-2 text-body-4 text-neutral2">{row.detail}</span> : null}
      </div>
      <time
        dateTime={new Date(row.atMs).toISOString()}
        title={clock.time(row.atMs)}
        className="text-body-3 text-neutral2 tabular-nums"
      >
        {clock.ago(row.atMs, now)}
      </time>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-body-3">
        {row.links.map((l) => (
          <HashscanLink key={l.href + l.label} href={l.href} quiet>
            {l.label}
          </HashscanLink>
        ))}
      </div>
    </li>
  );
}

export function DemoSkeleton() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        <span className="h-5 w-16 animate-pulse rounded-8 bg-skeleton" />
        <span className="h-10 w-full max-w-[600px] animate-pulse rounded-12 bg-skeleton" />
        <span className="h-12 w-full max-w-[720px] animate-pulse rounded-12 bg-skeleton" />
        <span className="h-11 w-44 animate-pulse rounded-full bg-skeleton" />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-3">
          <span className="h-7 w-64 animate-pulse rounded-12 bg-skeleton" />
          <span className="h-48 animate-pulse rounded-20 bg-skeleton" />
        </div>
      ))}
    </div>
  );
}
