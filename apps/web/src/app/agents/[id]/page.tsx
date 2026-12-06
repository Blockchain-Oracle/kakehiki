import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AgentHome } from "@/agents/agent-home";
import type { AgentAnswer } from "@/agents/api";
import { KIND } from "@/copy/agents";
import { draftOf } from "@/server/agent-actions";
import { agentRow, readAsks, statsFor, toView } from "@/server/agents";
import { owns } from "@/server/session";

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
export default async function AgentRoute({ params }: { params: Params }) {
  const row = await agentRow((await params).id).catch(() => null);
  if (!row) notFound();
  let initial: AgentAnswer | null = null;
  try {
    const [stats, owner] = await Promise.all([statsFor([row], "season"), owns(row.net, row.ownerAccount)]);
    const isOwner = owner !== null;
    initial = {
      agent: toView(row),
      stats: stats.get(row.id),
      copy: draftOf(row),
      isOwner,
      asks: isOwner ? await readAsks([row.id]) : [],
    } as AgentAnswer;
  } catch (error) {
    console.error("agent page", error);
  }
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <AgentHome id={row.id} initial={initial} />
    </main>
  );
}
