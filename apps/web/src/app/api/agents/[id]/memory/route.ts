import { editMemory, isRefusal } from "@/server/agent-actions";
import { agentRow, readMemory } from "@/server/agents";

const noStore = { "Cache-Control": "no-store" };

/** What it knows, saw and learned (public, like its decisions: the memory behind each decision is hashed on it). */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/agents/[id]/memory">,
): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });
  return Response.json({ items: await readMemory(row.id) }, { headers: noStore });
}

/** Owner only: `{action: teach | edit | forget | disagree | forget-all}`. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/agents/[id]/memory">,
): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });
  const result = await editMemory(row, await request.json().catch(() => null));
  if (isRefusal(result))
    return Response.json(
      { error: result.error, ...result.params },
      { status: result.status, headers: noStore },
    );
  return Response.json({ items: await readMemory(row.id) }, { headers: noStore });
}
