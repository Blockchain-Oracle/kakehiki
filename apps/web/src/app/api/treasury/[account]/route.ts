import { NETWORKS, type Network } from "@kakehiki/core";
import { readTreasury } from "@/server/treasury";

/** One treasury: balances, owners, every proposal (waiting ones read back from the mirror now), its agent. */
export async function GET(request: Request, ctx: RouteContext<"/api/treasury/[account]">): Promise<Response> {
  const { account } = await ctx.params;
  const net = new URL(request.url).searchParams.get("net") as Network;
  if (!(NETWORKS as readonly string[]).includes(net) || !/^0\.0\.\d+$/.test(account))
    return Response.json({ error: "bad-request" }, { status: 400 });
  const view = await readTreasury(net, account);
  if (!view) return Response.json({ error: "not-found" }, { status: 404 });
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
}
