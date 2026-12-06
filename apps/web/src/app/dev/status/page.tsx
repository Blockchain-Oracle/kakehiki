import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClockZoneProvider } from "@/clock/use-clock";
import type { ServiceId, ServiceState, ServiceStatus, StatusReport } from "@/server/status";
import { StatusPage, StatusSkeleton } from "@/status/status-page";

/**
 * Development-only: the Status page in the states a healthy deployment rarely shows (Slow, can't be read, nothing
 * readable, loading, closed: Mainnet before it opens), drawn from fixed reports so each can be captured. The live page draws the rest. A 404 in
 * production.
 */
export default function StatusStates({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<StatusSkeleton />}>
        <Fixture searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Fixture({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const { state = "slow" } = await searchParams;
  if (state === "loading") return <StatusSkeleton />;
  const now = Date.now();
  const row = (
    id: ServiceId,
    s: ServiceState,
    lastMs: number | null,
    facts: ServiceStatus["facts"] = {},
  ): ServiceStatus => ({ id, state: s, lastMs, lastHref: null, facts });
  const running: ServiceStatus[] = [
    row("prices", "ok", now - 1_000, { otherNet: "mainnet", otherMs: now - 1_000, otherState: "ok" }),
    row("house", "ok", now - 3_000),
    { ...row("settlement", "ok", now - 140_000, { overdue: 0 }), lastHref: "/markets/btc/5m" },
    row("archive", "ok", now - 100_000),
    row("agents", "ok", now - 20_000, { live: 6 }),
    row("funder", "ok", now - 1_000, { grantsLeft: 12 }),
    row("push", "ok", now - 600_000),
    row("api", "ok", now, { readMs: 42 }),
    row("mcp", "ok", now, { version: "0.1.0" }),
  ];
  const swap = (changes: Partial<Record<ServiceId, ServiceStatus>>) => running.map((s) => changes[s.id] ?? s);
  const unread = (id: ServiceId) => row(id, "unknown", null);
  const off = (id: ServiceId, facts: ServiceStatus["facts"] = {}) => row(id, "off", null, facts);
  const closed = state === "closed";
  const services = closed
    ? [
        row("prices", "ok", now - 1_000, { otherNet: "testnet", otherMs: now - 1_000, otherState: "ok" }),
        ...(["house", "settlement", "archive", "agents"] as const).map((id) => off(id)),
        off("funder", { why: "testnetOnly" }),
        off("push", { why: "offNetwork" }),
        row("api", "ok", now, { readMs: 38 }),
        row("mcp", "ok", now, { version: "0.1.0" }),
      ]
    : state === "unknown"
      ? swap({ settlement: unread("settlement"), agents: unread("agents") })
      : state === "unreadable"
        ? [
            ...(["prices", "house", "settlement", "archive", "agents", "funder", "push"] as const).map(
              unread,
            ),
            row("api", "down", now, { readMs: null }),
            row("mcp", "ok", now, { version: "0.1.0" }),
          ]
        : swap({
            prices: row("prices", "slow", now - 6_000, {
              otherNet: "mainnet",
              otherMs: now - 7_000,
              otherState: "slow",
            }),
            archive: row("archive", "slow", now - 420_000),
          });
  const report: StatusReport = { net: closed ? "mainnet" : "testnet", live: !closed, atMs: now, services };
  return (
    <ClockZoneProvider zone={null}>
      <StatusPage report={report} />
    </ClockZoneProvider>
  );
}
