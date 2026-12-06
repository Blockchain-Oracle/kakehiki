import { AGENT_KINDS, type AgentDraft, BUILT_KINDS } from "@kakehiki/core";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CreateAgent } from "@/agents/create-agent";
import { CREATE } from "@/copy/agents";
import { RowsSkeleton } from "@/kit/states";
import { draftOf } from "@/server/agent-actions";
import { agentRow } from "@/server/agents";

export const metadata: Metadata = {
  title: `${CREATE.title} · Kakehiki`,
  description:
    "Make an AI agent that reads the news and live prices and calls rounds for you, within limits Hedera enforces.",
};

type Search = Promise<{ copy?: string; kind?: string }>;

/**
 * Create agent; `?copy=<id>` fills it from that agent's kind, inputs and limits (A6), never its memory or picture;
 * `?kind=<kind>` starts on that kind (the Borrow page's Protect it opens a Liquidation guardian).
 */
export default function NewAgentRoute({ searchParams }: { searchParams: Search }) {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={CREATE.title} count={6} />}>
        <NewAgentLoader searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function NewAgentLoader({ searchParams }: { searchParams: Search }) {
  const { copy, kind } = await searchParams;
  await connection();
  const row = copy ? await agentRow(copy).catch(() => null) : null;
  // Only a kind people can make is copied: the House's own agent, for one, starts a fresh draft instead.
  const source = row && (BUILT_KINDS as readonly string[]).includes(row.kind) ? row : null;
  const startKind = (AGENT_KINDS as readonly string[]).includes(kind ?? "")
    ? (kind as AgentDraft["kind"])
    : null;
  return (
    <CreateAgent
      copy={source ? { draft: draftOf(source), name: source.name } : null}
      startKind={startKind && BUILT_KINDS.includes(startKind) ? startKind : null}
    />
  );
}
