import { NETWORKS, type Network } from "@kakehiki/core";
import type { Hex } from "viem";
import { readOwnerOrders } from "@/server/jobs";

/** Portfolio → Orders: an owner's orders on the order vault (public chain data, read by their EVM address). */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const net = url.searchParams.get("net") as Network;
  const owner = url.searchParams.get("owner") ?? "";
  if (!(NETWORKS as readonly string[]).includes(net) || !/^0x[0-9a-fA-F]{40}$/.test(owner))
    return Response.json({ error: "bad-request" }, { status: 400 });
  const found = await readOwnerOrders(net, owner as Hex);
  return Response.json(found, { headers: { "Cache-Control": "no-store" } });
}
