import { type EntityId, NETWORKS, type Network, treasuryCreateSchema } from "@kakehiki/core";
import { listTreasuries, registerTreasury } from "@/server/treasury";

const noStore = { "Cache-Control": "no-store" };
const ACCOUNT = /^0\.0\.\d+$/;

/**
 * The treasuries an account holds a seat in, or without `account` the newest listed on the network, for a visitor
 * (public chain data: owners are on each account's key).
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const net = url.searchParams.get("net") as Network;
  const account = url.searchParams.get("account");
  if (!(NETWORKS as readonly string[]).includes(net) || (account !== null && !ACCOUNT.test(account)))
    return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  return Response.json(
    { treasuries: await listTreasuries(net, account as EntityId | null) },
    { headers: noStore },
  );
}

/** Lists a treasury just created: the created account's key must match its owners and threshold on the mirror. */
export async function POST(request: Request): Promise<Response> {
  const parsed = treasuryCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const result = await registerTreasury(parsed.data);
  if (!result.ok) {
    const status = result.error === "not-mirrored" ? 202 : result.error === "exists" ? 409 : 422;
    return Response.json(result, { status, headers: noStore });
  }
  return Response.json(result, { status: 201, headers: noStore });
}
