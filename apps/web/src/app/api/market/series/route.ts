import { parseSeries } from "@/markets/model";
import { readPast, readSeriesCalls } from "@/server/market";
import { parseNetwork } from "@/settings/device";

/**
 * One series' history: `?net=&asset=btc&cadence=5m&before=<ms>` gives a page of past rounds (20, newest first, with
 * the cursor for the next) and, on the first page, the series' latest calls.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const series = parseSeries(params.get("asset") ?? "", params.get("cadence") ?? "");
  const before = Number(params.get("before") ?? Date.now());
  if (!series || !Number.isFinite(before)) return Response.json({ error: "bad-request" }, { status: 400 });
  try {
    const first = !params.has("before");
    const [past, calls] = await Promise.all([
      readPast(net, series.asset, series.cadence, before),
      first ? readSeriesCalls(net, series.asset, series.cadence) : Promise.resolve(null),
    ]);
    return Response.json({ past, calls }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("series read failed", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
