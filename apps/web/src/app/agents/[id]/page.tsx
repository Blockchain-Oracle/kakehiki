import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AgentHome } from "@/agents/agent-home";
import type { AgentAnswer } from "@/agents/api";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { HOME, KIND } from "@/copy/agents";
import { RowsSkeleton } from "@/kit/states";
import { draftOf } from "@/server/agent-actions";
import { agentRow, readAsks, readThinkingPaid, statsFor, toView } from "@/server/agents";
import { owns } from "@/server/session";

/** Agents and decisions are made at runtime, so these pages render per request (the shell reads the path). */
export const instant = false;

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const row = await agentRow((await params).id).catch(() => null);
  if (!row) return { title: "Agent · Kakehiki" };
  return {
    title: `${row.name} · Kakehiki`,
    description: `${row.name}, a ${KIND[row.kind].name} on Hedera: every decision it makes is on a Hedera topic before it acts.`,
  };
}

/** An agent's home: the same answer `/api/agents/[id]` gives, read here so the page draws on its first paint. */
export default function AgentRoute({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={HOME.crumb} count={8} />}>
        <AgentLoader params={params} />
      </Suspense>
    </main>
  );
}

async function AgentLoader({ params }: { params: Params }) {
  const { id } = await params;
  const jar = await cookies();
  await connection();
  const row = await agentRow(id).catch(() => null);
  if (!row) notFound();
  let initial: AgentAnswer | null = null;
  try {
    const [stats, owner, thinking] = await Promise.all([
      statsFor([row], "season"),
      owns(row.net, row.ownerAccount),
      readThinkingPaid(row.id),
    ]);
    const isOwner = owner !== null;
    initial = {
      agent: toView(row),
      stats: stats.get(row.id),
      copy: draftOf(row),
      isOwner,
      asks: isOwner ? await readAsks([row.id]) : [],
      thinking,
    };
  } catch (error) {
    console.error("agent page", error);
  }
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <AgentHome id={row.id} initial={initial} />
    </ClockZoneProvider>
  );
}
