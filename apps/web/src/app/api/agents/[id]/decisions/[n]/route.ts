import { agentRow, readDecision, toView } from "@/server/agents";

/** One decision with its model calls and neighbours, and the agent it belongs to (for its topic and Verify). */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/agents/[id]/decisions/[n]">,
): Promise<Response> {
  const { id, n } = await ctx.params;
  const number = Number(n);
  const row = await agentRow(id);
  if (!row || !Number.isSafeInteger(number) || number < 1)
    return Response.json({ error: "not-found" }, { status: 404 });
  const decision = await readDecision(row.id, number);
  if (!decision) return Response.json({ error: "not-found" }, { status: 404 });
  // A decision whose execution record is still to land can change; a closed one can't.
  const closed =
    decision.executionSeq !== null || decision.outcome === "hold" || decision.outcome === "blocked";
  return Response.json(
    { agent: toView(row), decision },
    { headers: { "Cache-Control": closed ? "public, max-age=300" : "no-store" } },
  );
}
