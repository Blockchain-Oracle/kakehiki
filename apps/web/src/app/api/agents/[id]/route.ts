import { z } from "zod";
import { controlAgent, deleteAgent, draftOf, isRefusal } from "@/server/agent-actions";
import { agentRow, readAsks, readThinkingPaid, statsFor, toView } from "@/server/agents";
import { owns } from "@/server/session";

const noStore = { "Cache-Control": "no-store" };

/**
 * One agent: its public view, its season numbers, the draft Copy fills in, and (for its signed-in owner) its asks.
 * Never its key or its uploaded picture's bytes.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/agents/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404, headers: noStore });
  try {
    const [stats, owner, thinking] = await Promise.all([
      statsFor([row], "season"),
      owns(row.net, row.ownerAccount),
      readThinkingPaid(row.id),
    ]);
    const isOwner = owner !== null;
    return Response.json(
      {
        agent: toView(row),
        stats: stats.get(row.id),
        copy: draftOf(row),
        isOwner,
        asks: isOwner ? await readAsks([row.id]) : [],
        thinking,
      },
      { headers: noStore },
    );
  } catch (error) {
    console.error("agent read", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  }
}

/** Owner controls: `{action: pause | resume | check | autonomy | sync-limits | profile}`. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/agents/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });
  const result = await controlAgent(row, await request.json().catch(() => null));
  if (isRefusal(result))
    return Response.json(
      { error: result.error, ...result.params },
      { status: result.status, headers: noStore },
    );
  return Response.json(result, { headers: noStore });
}

const deleteSchema = z.object({ confirm: z.string().max(40) });

/** Delete, confirmed by typing its name; the worker returns its HBAR and deletes its account. */
export async function DELETE(request: Request, ctx: RouteContext<"/api/agents/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const result = await deleteAgent(row, parsed.data.confirm);
  if (isRefusal(result))
    return Response.json(
      { error: result.error, ...result.params },
      { status: result.status, headers: noStore },
    );
  return Response.json(result, { headers: noStore });
}
