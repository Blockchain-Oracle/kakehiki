import { z } from "zod";
import { answerAsk, isRefusal } from "@/server/agent-actions";
import { agentRow } from "@/server/agents";

const answerSchema = z.object({ answer: z.enum(["approve", "decline"]) });

/** The owner's answer to an ask; the worker sends an approved one before it expires, or marks it expired. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/agents/[id]/asks/[askId]">,
): Promise<Response> {
  const { id, askId } = await ctx.params;
  const row = await agentRow(id);
  if (!row || !/^[0-9a-f-]{36}$/.test(askId)) return Response.json({ error: "not-found" }, { status: 404 });
  const parsed = answerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const result = await answerAsk(row, askId, parsed.data.answer, "web");
  if (isRefusal(result)) return Response.json({ error: result.error }, { status: result.status });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
