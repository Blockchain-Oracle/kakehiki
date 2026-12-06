import { readTestRead } from "@/server/agent-actions";
import { parseNetwork } from "@/settings/device";

/** A test read's state and, once done, what the agent saw, would do, the gate's checks and the thinking cost. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/agents/test-read/[id]">,
): Promise<Response> {
  const { id } = await ctx.params;
  const net = parseNetwork(new URL(request.url).searchParams.get("net"));
  const read = await readTestRead(id, net);
  if (!read) return Response.json({ error: "not-found" }, { status: 404 });
  return Response.json(read, { headers: { "Cache-Control": "no-store" } });
}
