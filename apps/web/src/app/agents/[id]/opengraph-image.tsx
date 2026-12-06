import { connection } from "next/server";
import { AgentCard, LandingCard } from "@/og/cards";
import { render, within } from "@/og/frame";
import { agentRow, statsFor } from "@/server/agents";

export const alt = "An agent on Kakehiki: its face, kind, and the number it is ranked by";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** An agent's share card: who it is and how it is doing this season. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const found = await within(2500, async () => {
    const row = await agentRow(id);
    if (!row || row.deletedAt) return null;
    const stats = await statsFor([row], "season").catch(() => null);
    return { row, stats: stats?.get(row.id) ?? null };
  });
  return render(found ? <AgentCard row={found.row} stats={found.stats} /> : <LandingCard series={null} />);
}
