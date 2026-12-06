import { connection } from "next/server";
import { DecisionCard, LandingCard } from "@/og/cards";
import { render, within } from "@/og/frame";
import { agentRow, readDecision } from "@/server/agents";

export const alt = "An agent's decision: what it did, why, and its record on Hedera";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** A decision's share card: what the agent did and why, in its own words, with its record on Hedera. */
export default async function Image({ params }: { params: Promise<{ id: string; n: string }> }) {
  await connection();
  const { id, n } = await params;
  const found = await within(2500, async () => {
    const row = await agentRow(id);
    const d = row && /^\d{1,9}$/.test(n) ? await readDecision(id, Number(n)) : null;
    return row && d ? { row, d } : null;
  });
  return render(found ? <DecisionCard row={found.row} d={found.d} /> : <LandingCard series={null} />);
}
