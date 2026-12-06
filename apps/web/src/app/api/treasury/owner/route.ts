import { type EntityId, NETWORKS, type Network } from "@kakehiki/core";
import { checkOwner } from "@/server/treasury";

/** Can this account take a seat: it exists, with one ECDSA or Ed25519 key (checked as the owner is typed). */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const net = url.searchParams.get("net") as Network;
  const account = url.searchParams.get("account") ?? "";
  if (!(NETWORKS as readonly string[]).includes(net) || !/^0\.0\.\d+$/.test(account))
    return Response.json({ error: "bad-request" }, { status: 400 });
  return Response.json(await checkOwner(net, account as EntityId), {
    headers: { "Cache-Control": "private, max-age=30" },
  });
}
