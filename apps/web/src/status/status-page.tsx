"use client";

import { NETWORK_NAMES, type Network } from "@kakehiki/core";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useClock } from "@/clock/use-clock";
import { STATUS } from "@/copy/status";
import { cn } from "@/kit/cn";
import type { ServiceState, ServiceStatus, StatusReport } from "@/server/status";

/** Each state's colours, as the House page's pill uses them. */
const TONE: Record<ServiceState, { dot: string; text: string }> = {
  ok: { dot: "bg-success", text: "text-success" },
  slow: { dot: "bg-warning", text: "text-warning-ink" },
  down: { dot: "bg-critical", text: "text-critical" },
  off: { dot: "bg-neutral3", text: "text-neutral2" },
  unknown: { dot: "bg-neutral3", text: "text-neutral2" },
};

const REFRESH_MS = 10_000;
const LEGEND: readonly ServiceState[] = ["ok", "slow", "down", "off", "unknown"];

function ago(ms: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - ms) / 1000));
  if (s < 1) return STATUS.ago.now;
  if (s < 60) return STATUS.ago.s(s);
  if (s < 3600) return STATUS.ago.m(Math.floor(s / 60));
  if (s < 86_400) return STATUS.ago.h(Math.floor(s / 3600));
  return STATUS.ago.d(Math.floor(s / 86_400));
}

/** The line under a service: what it last did, and the number that says how it's doing. */
function factLine(s: ServiceStatus, nowMs: number): string {
  if (s.state === "unknown") return STATUS.unread;
  const words = STATUS.service[s.id] as { last?: (ago: string) => string; never?: string };
  const parts: string[] = [];
  // Each service names its own sign of life ("Newest price 2 s ago"); a service that's off says why below instead.
  if (words.last && s.lastMs) parts.push(words.last(ago(s.lastMs, nowMs)));
  else if (words.never && s.state !== "off") parts.push(words.never);
  const f = s.facts;
  if (typeof f.otherNet === "string" && typeof f.otherMs === "number")
    parts.push(STATUS.facts.otherNet(NETWORK_NAMES[f.otherNet as Network], ago(f.otherMs, nowMs)));
  if (typeof f.overdue === "number" && s.state !== "off") parts.push(STATUS.facts.overdue(f.overdue));
  if (typeof f.live === "number" && f.live > 0) parts.push(STATUS.facts.live(f.live));
  if (typeof f.grantsLeft === "number") parts.push(STATUS.facts.grantsLeft(Math.max(0, f.grantsLeft)));
  if (typeof f.readMs === "number") parts.push(STATUS.facts.readMs(f.readMs));
  if (typeof f.version === "string") parts.push(STATUS.facts.version(f.version));
  return parts.join(" · ");
}

/** What a problem means for someone using Kakehiki: only under a service that isn't running as it should. */
function meaning(s: ServiceStatus): string | null {
  const words = STATUS.service[s.id] as { down: string; off?: string };
  if (s.state === "slow" || s.state === "down") return words.down;
  if (s.state === "off" && words.off) return words.off;
  return null;
}

/**
 * Status (S10 row 4): one line that sums it up, then every service with its state, its last sign of life and, when
 * it isn't running as it should, what that means for a visitor. Read on the server; refreshed every 10 s.
 */
export function StatusPage({ report }: { report: StatusReport }) {
  const router = useRouter();
  const clock = useClock();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [router]);

  const network = NETWORK_NAMES[report.net];
  const issues = report.services.filter((s) => s.state === "slow" || s.state === "down").length;
  const unread = report.services.filter((s) => s.state === "unknown").length;
  // The worst state decides the band's colour; a part that couldn't be read is said apart from one with a problem.
  const summary: ServiceState = report.services.some((s) => s.state === "down")
    ? "down"
    : issues > 0
      ? "slow"
      : unread > 0
        ? "unknown"
        : "ok";
  const summaryLine =
    issues > 0
      ? STATUS.summary.issues(issues)
      : unread > 0
        ? STATUS.summary.unknown(unread)
        : STATUS.summary.ok;

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-subheading-1 text-neutral1 md:text-heading-3">{STATUS.heading}</h1>
        <p className="text-body-2 text-neutral2">{STATUS.sub(network)}</p>
      </header>

      <section
        role="status"
        className={cn(
          "flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-20 px-5 py-4",
          summary === "ok"
            ? "bg-success-secondary"
            : summary === "down"
              ? "bg-critical-secondary"
              : summary === "slow"
                ? "bg-warning-secondary"
                : "bg-surface2",
        )}
      >
        <span className={cn("flex items-center gap-2 text-subheading-2", TONE[summary].text)}>
          <span aria-hidden className={cn("size-2.5 rounded-full", TONE[summary].dot)} />
          {summaryLine}
        </span>
        <span className="text-body-4 text-neutral2 tabular-nums">
          {STATUS.checked(`${clock.clock(report.atMs, true)} ${clock.zoneName}`)}
        </span>
      </section>

      {!report.live ? <p className="text-body-3 text-neutral2">{STATUS.notLive(network)}</p> : null}

      <ul className="flex flex-col rounded-20 border border-surface3">
        {report.services.map((s) => {
          const words = STATUS.service[s.id];
          const why = meaning(s);
          const fact = factLine(s, report.atMs);
          return (
            <li
              key={s.id}
              className="flex flex-col gap-1 border-surface3 border-t px-5 py-4 first:border-t-0"
              data-testid={`status-${s.id}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-subheading-2 text-neutral1">{words.name}</span>
                  <span className="text-body-3 text-neutral2">{words.does}</span>
                </div>
                <span className={cn("flex shrink-0 items-center gap-1.5 text-button-3", TONE[s.state].text)}>
                  <span aria-hidden className={cn("size-2 rounded-full", TONE[s.state].dot)} />
                  {STATUS.state[s.state]}
                </span>
              </div>
              {fact ? <span className="text-body-4 text-neutral2 tabular-nums">{fact}</span> : null}
              {why ? (
                <p className={cn("text-body-3", s.state === "off" ? "text-neutral2" : TONE[s.state].text)}>
                  {why}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <ul aria-label={STATUS.legendLabel} className="flex flex-wrap gap-x-5 gap-y-2">
        {LEGEND.map((state) => (
          <li key={state} className="flex items-center gap-1.5 text-body-4 text-neutral2">
            <span aria-hidden className={cn("size-2 rounded-full", TONE[state].dot)} />
            <span className="text-neutral1">{STATUS.state[state]}</span>
            {STATUS.legend[state]}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The page's own shape while the first read runs: the heading, the summary band and a row per service. */
export function StatusSkeleton() {
  return (
    <div role="status" aria-busy className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      <span className="sr-only">{STATUS.loading}</span>
      <div className="flex flex-col gap-2">
        <span className="h-8 w-32 animate-pulse rounded-12 bg-skeleton" />
        <span className="h-4 w-80 animate-pulse rounded-8 bg-skeleton max-sm:w-56" />
      </div>
      <span className="h-14 animate-pulse rounded-20 bg-skeleton" />
      <div className="flex flex-col rounded-20 border border-surface3">
        {Object.keys(STATUS.service).map((id) => (
          <div
            key={id}
            className="flex items-start justify-between gap-4 border-surface3 border-t px-5 py-4 first:border-t-0"
          >
            <span className="flex flex-col gap-2">
              <span className="h-4 w-28 animate-pulse rounded-8 bg-skeleton" />
              <span className="h-3 w-56 animate-pulse rounded-8 bg-skeleton max-sm:w-40" />
            </span>
            <span className="h-4 w-16 animate-pulse rounded-8 bg-skeleton" />
          </div>
        ))}
      </div>
    </div>
  );
}
