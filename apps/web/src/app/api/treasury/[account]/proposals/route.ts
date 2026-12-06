import { type EntityId, NETWORKS } from "@kakehiki/core";
import { z } from "zod";
import { registerProposal } from "@/server/treasury";

const noStore = { "Cache-Control": "no-store" };
const bodySchema = z.object({
  net: z.enum(NETWORKS),
  txId: z.string().regex(/^0\.0\.\d+@\d+\.\d+$/),
  newOwners: z
    .array(z.string().regex(/^0\.0\.\d+$/))
    .max(8)
    .default([]),
});

/** Records a proposal just made: its schedule, read from the mirror, must have this treasury as payer. */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/treasury/[account]/proposals">,
): Promise<Response> {
  const { account } = await ctx.params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !/^0\.0\.\d+$/.test(account))
    return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const { net, txId, newOwners } = parsed.data;
  const result = await registerProposal(net, account, txId, newOwners as EntityId[]);
  if (!result.ok) {
    const status = result.error === "not-mirrored" ? 202 : result.error === "exists" ? 409 : 422;
    return Response.json(result, { status, headers: noStore });
  }
  return Response.json(result, { status: 201, headers: noStore });
}
