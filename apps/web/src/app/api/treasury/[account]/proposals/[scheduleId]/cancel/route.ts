import { type EntityId, NETWORKS } from "@kakehiki/core";
import { z } from "zod";
import { owns } from "@/server/session";
import { askCancel } from "@/server/treasury";

const noStore = { "Cache-Control": "no-store" };
const bodySchema = z.object({ net: z.enum(NETWORKS), by: z.string().regex(/^0\.0\.\d+$/) });

/**
 * An owner asks the app to cancel a waiting proposal, signed in as that owner (the web app holds no key: the worker
 * signs the delete with the app's cancel key).
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/treasury/[account]/proposals/[scheduleId]/cancel">,
): Promise<Response> {
  const { account, scheduleId } = await ctx.params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const { net, by } = parsed.data;
  if (!(await owns(net, by))) return Response.json({ error: "sign-in" }, { status: 401, headers: noStore });
  const result = await askCancel(net, account, scheduleId, by as EntityId);
  if (!result.ok)
    return Response.json(result, { status: result.error === "not-owner" ? 403 : 409, headers: noStore });
  return Response.json(result, { headers: noStore });
}
