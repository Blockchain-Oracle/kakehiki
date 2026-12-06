"use client";

import { NETWORK_NAMES, type Network } from "@kakehiki/core";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { STATUS } from "@/copy/status";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { useNow } from "@/live/clock";
import { useOnline } from "@/live/online";
import type { ServiceId, ServiceState, ServiceStatus, StatusReport } from "@/server/status";
import { useShell } from "@/shell/shell-state";

/** Each state's colours, as the House page's pill uses them. Unknown is a hollow ring, never Not running's dot. */
const TONE: Record<ServiceState, { dot: string; text: string }> = {
  ok: { dot: "bg-success", text: "text-success" },
  slow: { dot: "bg-warning", text: "text-warning-ink" },
  down: { dot: "bg-critical", text: "text-critical" },
  off: { dot: "bg-neutral3", text: "text-neutral2" },
  unknown: { dot: "border-[1.5px] border-neutral2", text: "text-neutral2" },
};

/** Where each service lives in the app, when it has a place of its own: its name opens it. */
const PLACE: Partial<Record<ServiceId, string>> = {
  prices: "/markets",
  house: "/house",
  agents: "/agents",
  push: "/status?panel=notifications",
  mcp: "/status?panel=developers",
};

const REFRESH_MS = 10_000;
/** No fresh read for this long (offline, or the site not answering): the band stops vouching for anything. */
const STALE_MS = 30_000;
const LEGEND: readonly ServiceState[] = ["ok", "slow", "down", "off", "unknown"];

function ago(ms: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - ms) / 1000));
  if (s < 1) return STATUS.ago.now;
  if (s < 60) return STATUS.ago.s(s);
  if (s < 3600) return STATUS.ago.m(Math.floor(s / 60));
  if (s < 86_400) return STATUS.ago.h(Math.floor(s / 3600));
  return STATUS.ago.d(Math.floor(s / 86_400));
}

interface Part {
  text: string;
  href?: string;
  /** Coloured when it isn't on time: the other network's age, the stopped worker. */
  tone?: ServiceState;
}

/** What a service last did, and the numbers that say how it's doing; each mention opens what it names. */
function factParts(s: ServiceStatus, nowMs: number): Part[] {
  if (s.state === "unknown") return [{ text: STATUS.unread }];
  const words = STATUS.service[s.id] as { last?: (ago: string) => string; never?: string };
  const f = s.facts;
  const parts: Part[] = [];
  // A service that is off says why below; its last sign of life would only contradict that.
  if (words.last && s.lastMs && s.state !== "off")
    parts.push({ text: words.last(ago(s.lastMs, nowMs)), href: s.lastHref ?? undefined });
  // With no live agent there is nothing to check: the count below says so instead.
  else if (words.never && s.state !== "off" && f.live !== 0) parts.push({ text: words.never });
  if (typeof f.workerMs === "number")
    parts.push({ text: STATUS.facts.worker(ago(f.workerMs, nowMs)), tone: s.state });
  if (typeof f.otherNet === "string" && typeof f.otherMs === "number")
    parts.push({
      text: STATUS.facts.otherNet(NETWORK_NAMES[f.otherNet as Network], ago(f.otherMs, nowMs)),
      tone: (f.otherState as ServiceState | null) ?? undefined,
    });
  // A stopped worker already explains the wait; the count would only push the row onto a third line.
  if (typeof f.overdue === "number" && s.state !== "off" && typeof f.workerMs !== "number")
    parts.push({ text: STATUS.facts.overdue(f.overdue) });
  if (typeof f.live === "number" && s.state !== "off")
    parts.push({ text: STATUS.facts.live(f.live), href: "/agents" });
  if (typeof f.grantsLeft === "number")
    parts.push({ text: STATUS.facts.grantsLeft(Math.max(0, f.grantsLeft)) });
  if (typeof f.readMs === "number") parts.push({ text: STATUS.facts.readMs(f.readMs) });
  if (typeof f.version === "string") parts.push({ text: STATUS.facts.version(f.version) });
  return parts;
}

function FactPart({ part }: { part: Part }) {
  const tone = part.tone && part.tone !== "ok" ? TONE[part.tone].text : undefined;
  if (part.href?.startsWith("http"))
    return (
      <HashscanLink href={part.href} wrap>
        {part.text}
      </HashscanLink>
    );
  if (part.href)
    return (
      <Link href={part.href} className="text-accent1-ink underline-offset-2 hover:underline">
        {part.text}
      </Link>
    );
  return <span className={tone}>{part.text}</span>;
}

/** What a problem means for someone using Kakehiki, in one sentence, with the way round it when there is one. */
function Meaning({ s }: { s: ServiceStatus }) {
  const { openPanel } = useShell();
  const words = STATUS.service[s.id] as { down: string; off?: string; fix?: string } & Record<
    string,
    unknown
  >;
  // A service off for a reason of its own (Testnet only, the network not open) says that reason instead.
  const why = typeof s.facts.why === "string" ? words[s.facts.why] : undefined;
  const text =
    s.state === "slow" || s.state === "down"
      ? words.down
      : s.state === "off"
        ? typeof why === "string"
          ? why
          : words.off
        : null;
  if (!text) return null;
  return (
    <p
      className={cn(
        "col-span-2 text-body-3 md:col-span-3",
        s.state === "off" ? "text-neutral1" : TONE[s.state].text,
      )}
    >
      {text}
      {words.fix ? (
        <>
          {" "}
          <button
            type="button"
            onClick={() => openPanel("main")}
            className="text-accent1-ink underline-offset-2 hover:underline"
          >
            {words.fix}
          </button>
        </>
      ) : null}
    </p>
  );
}

function Dot({ state, className }: { state: ServiceState; className?: string }) {
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", TONE[state].dot, className)} />;
}

function ServiceRow({ s, nowMs }: { s: ServiceStatus; nowMs: number }) {
  const words = STATUS.service[s.id];
  const place = PLACE[s.id];
  const parts = factParts(s, nowMs);
  return (
    <li
      className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 border-surface3 border-t px-5 py-3 first:border-t-0 md:grid-cols-[minmax(0,1fr)_auto_7rem]"
      data-testid={`status-${s.id}`}
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 md:col-start-1 md:row-start-1">
        {place ? (
          <Link href={place} className="group text-subheading-2 text-neutral1 hover:text-accent1-ink">
            {words.name}
            <ChevronRight
              aria-hidden
              className="ml-0.5 inline size-4 align-[-2px] text-neutral3 group-hover:text-accent1-ink"
            />
          </Link>
        ) : (
          <span className="text-subheading-2 text-neutral1">{words.name}</span>
        )}
        <span className="hidden text-body-4 text-neutral2 md:inline">{words.does}</span>
      </div>
      <span
        className={cn(
          "flex items-center gap-1.5 justify-self-end text-button-3 md:col-start-3 md:row-start-1",
          TONE[s.state].text,
        )}
      >
        <Dot state={s.state} />
        {STATUS.state[s.state]}
      </span>
      {parts.length > 0 ? (
        <p className="col-span-2 flex flex-wrap items-center gap-x-1.5 text-body-3 text-neutral1 tabular-nums md:col-span-1 md:col-start-2 md:row-start-1 md:justify-end">
          {parts.map((part, i) => (
            // Each separator travels with the fact after it, so a wrapped line never ends on a dot.
            <span key={part.text} className="inline-flex items-center gap-x-1.5">
              {i > 0 ? (
                <span aria-hidden className="text-neutral3">
                  ·
                </span>
              ) : null}
              <FactPart part={part} />
            </span>
          ))}
        </p>
      ) : null}
      <span className="col-span-2 text-body-4 text-neutral2 md:hidden">{words.does}</span>
      <Meaning s={s} />
    </li>
  );
}

/**
 * Status (S10 row 4): one line that sums it up, then every service with its state, its last sign of life and, when
 * it isn't running as it should, what that means for a visitor. Read on the server; refreshed every 10 s. With no
 * fresh read for 30 s (offline, or the site not answering) the band turns grey instead of vouching for old news.
 */
export function StatusPage({ report }: { report: StatusReport }) {
  const router = useRouter();
  const clock = useClock();
  const online = useOnline();
  const now = useNow(report.atMs);
  useEffect(() => {
    const timer = window.setInterval(() => {
      // Offline, a refresh would only fail into the browser's own error page: wait for the network instead.
      if (navigator.onLine) router.refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [router]);

  // When this browser last received a report: its own clock, so a skewed clock never reads as stale.
  const [seenMs, setSeenMs] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new report (a new atMs) is what restarts the count
  useEffect(() => setSeenMs(Date.now()), [report.atMs]);
  const stale = !online || (seenMs > 0 && now - seenMs > STALE_MS);

  const network = NETWORK_NAMES[report.net];
  const issues = report.services.filter((s) => s.state === "slow" || s.state === "down").length;
  const unread = report.services.filter((s) => s.state === "unknown").length;
  // The worst state decides the band's colour; a part that couldn't be read is said apart from one with a problem.
  // A network that isn't open says so in the band itself, in grey, never under a green "Everything is running".
  const closed = !report.live && issues === 0 && unread === 0;
  const summary: ServiceState = stale
    ? "unknown"
    : report.services.some((s) => s.state === "down")
      ? "down"
      : issues > 0
        ? "slow"
        : unread > 0
          ? "unknown"
          : closed
            ? "off"
            : "ok";
  const summaryLine = stale
    ? STATUS.summary.stale
    : issues > 0
      ? unread > 0
        ? STATUS.summary.both(issues, unread)
        : STATUS.summary.issues(issues)
      : unread > 0
        ? STATUS.summary.unknown(unread)
        : closed
          ? STATUS.notLive(network)
          : STATUS.summary.ok;
  const checkedAt = `${clock.clock(report.atMs, true)} ${clock.zoneName}`;

  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-heading-3 text-neutral1">{STATUS.heading}</h1>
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
          <Dot state={summary} className="size-2.5" />
          {summaryLine}
        </span>
        <span className="text-body-4 text-neutral2 tabular-nums">
          {stale ? STATUS.lastChecked(checkedAt) : STATUS.checked(checkedAt)}
        </span>
      </section>

      {!report.live && !closed ? (
        <p className="text-body-3 text-neutral1">{STATUS.notLive(network)}</p>
      ) : null}

      <ul className="flex flex-col rounded-20 border border-surface3">
        {report.services.map((s) => (
          <ServiceRow key={s.id} s={s} nowMs={report.atMs} />
        ))}
      </ul>
      <ul aria-label={STATUS.legendLabel} className="flex flex-wrap gap-x-5 gap-y-2">
        {LEGEND.map((state) => (
          <li key={state} className="flex items-center gap-1.5 text-body-4 text-neutral2">
            <Dot state={state} />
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
    <div role="status" aria-busy className="mx-auto flex w-full max-w-[880px] flex-col gap-5">
      <span className="sr-only">{STATUS.loading}</span>
      <div className="flex flex-col gap-2">
        <span className="h-7 w-28 animate-pulse rounded-12 bg-skeleton" />
        <span className="h-5 w-40 animate-pulse rounded-8 bg-skeleton" />
      </div>
      <span className="h-14 animate-pulse rounded-20 bg-skeleton" />
      <div className="flex flex-col rounded-20 border border-surface3">
        {Object.keys(STATUS.service).map((id) => (
          <div
            key={id}
            className="flex items-center justify-between gap-4 border-surface3 border-t px-5 py-3 first:border-t-0"
          >
            <span className="flex flex-col gap-2 md:flex-row md:items-center md:gap-3">
              <span className="h-4 w-24 animate-pulse rounded-8 bg-skeleton" />
              <span className="h-3 w-48 animate-pulse rounded-8 bg-skeleton max-sm:w-40" />
            </span>
            <span className="flex items-center gap-6">
              <span className="hidden h-4 w-40 animate-pulse rounded-8 bg-skeleton md:block" />
              <span className="h-4 w-16 animate-pulse rounded-8 bg-skeleton" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
