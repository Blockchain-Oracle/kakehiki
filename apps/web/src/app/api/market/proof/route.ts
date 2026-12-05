import { parseSeries } from "@/markets/model";
import { readRoundProof } from "@/server/proof";
import { parseNetwork } from "@/settings/device";

/**
 * One round's proof: `?net=&asset=btc&cadence=5m&start=<ms>` gives its opening and closing prices with every record
 * of them (PriceGate's, the archiver's signed Supra proof and its HCS message), Chainlink beside each, and the
 * settle transaction. Verify in the browser checks each against the mirror node.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const series = parseSeries(params.get("asset") ?? "", params.get("cadence") ?? "");
  const start = Number(params.get("start"));
  if (!series || !Number.isSafeInteger(start) || start % 300_000 !== 0 || start > Date.now()) {
    return Response.json({ error: "bad-request" }, { status: 400 });
  }
  try {
    const proof = await readRoundProof(net, series.asset, series.cadence, start);
    return Response.json(proof, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("proof read failed", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
