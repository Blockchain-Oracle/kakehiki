import { agentRow } from "@/server/agents";
import { readJob } from "@/server/jobs";

/** A Smart DCA or Order manager agent's plan or orders, as DcaScheduler and the order vault have them. */
export async function GET(_request: Request, ctx: RouteContext<"/api/agents/[id]/job">): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });
  const job = await readJob(row);
  if (!job) return Response.json({ error: "not-a-job" }, { status: 409 });
  return Response.json(job, { headers: { "Cache-Control": "no-store" } });
}
