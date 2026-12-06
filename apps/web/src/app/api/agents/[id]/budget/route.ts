import { readBudget } from "@/server/agent-actions";
import { agentRow } from "@/server/agents";

/** Its budget as the chain has it: the owner's USDC allowance to the vault and its `AgentPolicy` limits. */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/agents/[id]/budget">,
): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });
  const budget = await readBudget(row);
  if (!budget) return Response.json({ error: "no-deployment" }, { status: 409 });
  return Response.json(budget, { headers: { "Cache-Control": "no-store" } });
}
