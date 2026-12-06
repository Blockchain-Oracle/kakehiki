import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DecisionPage } from "@/agents/decision-page";
import { DECISION } from "@/copy/agents";
import { agentRow, readDecision, toView } from "@/server/agents";

type Params = Promise<{ id: string; n: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id, n } = await params;
  const row = await agentRow(id).catch(() => null);
  return { title: `${DECISION.title(Number(n))}${row ? ` · ${row.name}` : ""} · Kakehiki` };
}

/** One decision, with its proof on Hedera and Verify. */
export default async function DecisionRoute({ params }: { params: Params }) {
  const { id, n: nText } = await params;
  const n = Number(nText);
  if (!Number.isInteger(n) || n < 1) notFound();
  const row = await agentRow(id).catch(() => null);
  if (!row) notFound();
  const decision = await readDecision(row.id, n).catch(() => null);
  if (!decision) notFound();
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <DecisionPage id={row.id} n={n} initial={{ agent: toView(row), decision }} />
    </main>
  );
}
