import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { DecisionPage } from "@/agents/decision-page";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { DECISION } from "@/copy/agents";
import { RowsSkeleton } from "@/kit/states";
import { agentRow, readDecision, toView } from "@/server/agents";

/** Agents and decisions are made at runtime, so these pages render per request (the shell reads the path). */
export const instant = false;

type Params = Promise<{ id: string; n: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id, n } = await params;
  const row = await agentRow(id).catch(() => null);
  return { title: `${DECISION.title(Number(n))}${row ? ` · ${row.name}` : ""} · Kakehiki` };
}

/** One decision, with its proof on Hedera and Verify. */
export default function DecisionRoute({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={DECISION.proof} count={8} />}>
        <DecisionLoader params={params} />
      </Suspense>
    </main>
  );
}

async function DecisionLoader({ params }: { params: Params }) {
  const { id, n: nText } = await params;
  const jar = await cookies();
  await connection();
  const n = Number(nText);
  if (!Number.isInteger(n) || n < 1) notFound();
  const row = await agentRow(id).catch(() => null);
  if (!row) notFound();
  const decision = await readDecision(row.id, n).catch(() => null);
  if (!decision) notFound();
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <DecisionPage id={row.id} n={n} initial={{ agent: toView(row), decision }} />
    </ClockZoneProvider>
  );
}
