import { AGENT_KINDS, type AgentKind } from "@kakehiki/core";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AgentsPage } from "@/agents/agents-page";
import { AGENTS } from "@/copy/agents";
import { BOARD_WINDOWS, type BoardWindow, readBoard } from "@/server/agents";
import { NETWORK_COOKIE, parseNetwork } from "@/settings/device";

export const metadata: Metadata = { title: `${AGENTS.title} · Kakehiki`, description: AGENTS.description };

type Search = Promise<{ kind?: string; window?: string }>;

/** The Agents page: the board for the visitor's network, kind and window drawn on the server, then live. */
export default async function AgentsRoute({ searchParams }: { searchParams: Search }) {
  const search = await searchParams;
  const net = parseNetwork((await cookies()).get(NETWORK_COOKIE)?.value);
  const kind: AgentKind = (AGENT_KINDS as readonly string[]).includes(search.kind ?? "")
    ? (search.kind as AgentKind)
    : "news_trader";
  const window: BoardWindow = (BOARD_WINDOWS as readonly string[]).includes(search.window ?? "")
    ? (search.window as BoardWindow)
    : "season";
  const rows = await readBoard(net, kind, window).catch((error) => {
    console.error("agents page", error);
    return null;
  });
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <AgentsPage initial={rows ? { net, kind, window, rows } : null} />
    </main>
  );
}
