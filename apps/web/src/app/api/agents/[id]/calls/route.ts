import { agentRow, readAgentCalls } from "@/server/agents";

/** The calls the agent made for its owner, with their rounds and results. */
export async function GET(_request: Request, ctx: RouteContext<"/api/agents/[id]/calls">): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });
  const calls = row.evmAddress ? await readAgentCalls(row.net, row.evmAddress) : [];
  return Response.json({ calls }, { headers: { "Cache-Control": "no-store" } });
}
