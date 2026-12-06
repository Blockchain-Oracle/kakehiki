import { readHouseDecisions } from "@/server/house";
import { parseNetwork } from "@/settings/device";

/** The House agent's older decisions from its topic, newest first: `?net=&before=<sequence>` for each next page. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const before = Number(params.get("before"));
  if (!Number.isSafeInteger(before) || before <= 0)
    return Response.json({ error: "before" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    const page = await readHouseDecisions(net, before);
    // A page under a sequence number never changes but for an execution record still to land: a short cache.
    return Response.json(page, { headers: { "Cache-Control": "public, max-age=30" } });
  } catch (error) {
    console.error("house decisions read", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
