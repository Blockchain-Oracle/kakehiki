import { NETWORKS, type Network } from "@kakehiki/core";
import type { Hex } from "viem";
import { readBorrow } from "@/server/borrow";

/** The borrow place: the market, and with `owner` their position, guard and history (public chain data). */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const net = url.searchParams.get("net") as Network;
  const owner = url.searchParams.get("owner");
  if (
    !(NETWORKS as readonly string[]).includes(net) ||
    (owner !== null && !/^0x[0-9a-fA-F]{40}$/.test(owner))
  )
    return Response.json({ error: "bad-request" }, { status: 400 });
  const view = await readBorrow(net, owner as Hex | null);
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
}
