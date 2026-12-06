import { readSettlements } from "@/server/house";
import { parseNetwork } from "@/settings/device";

/** The rounds the House settled with calls on them, newest first: `?net=&before=<ms>` for the next page. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const before = Number(params.get("before"));
  try {
    const page = await readSettlements(net, Number.isSafeInteger(before) && before > 0 ? before : undefined);
    return Response.json(page, { headers: { "Cache-Control": "public, max-age=15" } });
  } catch (error) {
    console.error("settlements read", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
