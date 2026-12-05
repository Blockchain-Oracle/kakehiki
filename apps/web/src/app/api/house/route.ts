import { NAV_RANGES, type NavRange, readHouseAgent, readHouseNav } from "@/server/house";
import { parseNetwork } from "@/settings/device";

/**
 * The House at a glance beyond the board: `?net=&range=1D|1W|All` gives the vault's NAV over the range (dollars,
 * oldest first) and the House agent's account, balances and latest decisions. Public data; nothing is written.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const range = (params.get("range") ?? "1D") as NavRange;
  if (!NAV_RANGES.includes(range)) return Response.json({ error: "bad-request" }, { status: 400 });
  try {
    const [nav, agent] = await Promise.all([readHouseNav(net, range), readHouseAgent(net)]);
    return Response.json(
      { range, nav, agent, readAtMs: Date.now() },
      { headers: { "Cache-Control": "public, max-age=30" } },
    );
  } catch (error) {
    console.error("house read", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
