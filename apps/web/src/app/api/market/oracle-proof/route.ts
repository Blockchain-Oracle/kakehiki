import { ASSETS, NETWORKS, type Network, SUPRA_PAIRS } from "@kakehiki/core";
import { fetchSupraProof, type SupraProof } from "@kakehiki/hedera";
import { z } from "zod";

const query = z.object({ net: z.enum(NETWORKS), asset: z.enum(ASSETS) });

/** Pages waiting on the same pair share one read within this long; Supra signs a new observation about every second. */
const SHARE_MS = 300;
const recent = new Map<string, { atMs: number; read: Promise<SupraProof> }>();

function proofFor(net: Network, pair: number): Promise<SupraProof> {
  const key = `${net}:${pair}`;
  const hit = recent.get(key);
  if (hit && Date.now() - hit.atMs < SHARE_MS) return hit.read;
  const read = fetchSupraProof(net, [pair]);
  recent.set(key, { atMs: Date.now(), read });
  read.catch(() => recent.delete(key));
  return read;
}

/**
 * Supra's newest signed proof for one asset, passed through as Supra gave it (D37): a page waiting on its own live
 * request keeps these, and if nobody has filled the request after 8 s it fills it itself with the first one observed in
 * the request's window. Supra's server refuses browser requests (no CORS for JSON), hence this hop; the proof is signed
 * by Supra's committee and checked on chain, so nothing here can alter what it proves.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const parsed = query.safeParse({ net: params.get("net"), asset: params.get("asset") });
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const { net, asset } = parsed.data;
  const pair = SUPRA_PAIRS[asset];
  try {
    const proof = await proofFor(net, pair);
    const seen = proof.observations.find((o) => o.pair === pair);
    if (!seen) return Response.json({ error: "no-observation" }, { status: 502 });
    return Response.json(
      {
        proofBytes: proof.proofBytes,
        observedMs: seen.timestampMs,
        price: seen.price.toString(),
        decimals: seen.decimals,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("oracle proof read failed", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
