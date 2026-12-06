import type { ChatTurn } from "@kakehiki/agents/talk";
import { z } from "zod";
import { agentRow } from "@/server/agents";
import { askAgent } from "@/server/ask";
import { ipHash } from "@/server/requester";
import { owns } from "@/server/session";

const noStore = { "Cache-Control": "no-store" };

const bodySchema = z.object({
  question: z.string().trim().min(2).max(400),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(600) }))
    .max(12)
    .default([]),
});

/** "Ask {name}" from the agent's page: the shared ask (`askAgent`), with the caller proven by this request's cookie. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/agents/[id]/ask-agent">,
): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row || row.deletedAt) return Response.json({ error: "not-found" }, { status: 404, headers: noStore });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const owner = await owns(row.net, row.ownerAccount);
  const result = await askAgent(row, parsed.data.question, parsed.data.history as ChatTurn[], {
    owner,
    rateKey: ipHash(request),
  });
  if ("error" in result)
    return Response.json({ error: result.error }, { status: result.status, headers: noStore });
  return Response.json(result, { headers: noStore });
}
