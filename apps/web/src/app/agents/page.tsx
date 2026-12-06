import { AGENT_KINDS, type AgentKind } from "@kakehiki/core";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { AgentsPage } from "@/agents/agents-page";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { AGENTS } from "@/copy/agents";
import { RowsSkeleton } from "@/kit/states";
import { BOARD_WINDOWS, type BoardWindow, readBoard } from "@/server/agents";
import { NETWORK_COOKIE, parseNetwork } from "@/settings/device";

export const metadata: Metadata = { title: `${AGENTS.title} · Kakehiki`, description: AGENTS.description };

type Search = Promise<{ kind?: string; window?: string }>;

/** The Agents page: the board for the visitor's network, kind and window drawn on the server, then live. */
export default function AgentsRoute({ searchParams }: { searchParams: Search }) {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={AGENTS.title} count={8} />}>
        <AgentsLoader searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function AgentsLoader({ searchParams }: { searchParams: Search }) {
  const search = await searchParams;
  const jar = await cookies();
  const net = parseNetwork(jar.get(NETWORK_COOKIE)?.value);
  await connection();
  const kind: AgentKind = (AGENT_KINDS as readonly string[]).includes(search.kind ?? "")
    ? (search.kind as AgentKind)
    : "news_trader";
  const window: BoardWindow = (BOARD_WINDOWS as readonly string[]).includes(search.window ?? "")
    ? (search.window as BoardWindow)
    : "season";
  const rows = await readBoard(net, kind, window).catch((error: unknown) => {
    console.error("agents page", error);
    return null;
  });
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <AgentsPage initial={rows ? { net, kind, window, rows } : null} />
    </ClockZoneProvider>
  );
}
