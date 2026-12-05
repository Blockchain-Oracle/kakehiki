import { isRefusal, queueTestRead } from "@/server/agent-actions";

/** Queues a test read of the stepper's draft (`{net, owner, draft}`); poll `/api/agents/test-read/<id>`. */
export async function POST(request: Request): Promise<Response> {
  const result = await queueTestRead(await request.json().catch(() => null));
  if (isRefusal(result))
    return Response.json({ error: result.error, ...result.params }, { status: result.status });
  return Response.json(result, { status: 202, headers: { "Cache-Control": "no-store" } });
}
