import { ASSETS, type Asset } from "@kakehiki/core";
import { isInterval } from "@/markets/history";
import { readHistory } from "@/server/history";

/** A chart's candles: `?asset=BTC&interval=1m|5m|1h|1d`, oldest first, as [ms, open, high, low, close]. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const asset = params.get("asset");
  const interval = params.get("interval");
  if (!ASSETS.includes(asset as Asset) || !isInterval(interval)) {
    return Response.json({ error: "bad-request" }, { status: 400 });
  }
  try {
    const bars = await readHistory(asset as Asset, interval);
    return Response.json({ bars }, { headers: { "Cache-Control": "public, max-age=30" } });
  } catch (error) {
    console.error("history read failed", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
