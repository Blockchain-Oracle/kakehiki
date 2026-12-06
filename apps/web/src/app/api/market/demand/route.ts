import { CADENCES, NETWORKS, PRICE_RULES } from "@kakehiki/core";
import { demandPrice } from "@kakehiki/db";
import { z } from "zod";
import { db } from "@/server/db";
import { browserOf } from "@/server/requester";

const body = z.object({ net: z.enum(NETWORKS), boundaryMs: z.number().int() });

/**
 * "Open live entries" on a quiet round (D46): asks the keeper to put the round's opening price on chain, which opens
 * its live lane once final. Only a boundary that has passed and can still be submitted (until T + 9 min 30 s), on the
 * 5-minute grid every round starts on.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const { net, boundaryMs } = parsed.data;
  const now = Date.now();
  const grid = CADENCES["5m"] * 1000;
  if (boundaryMs % grid !== 0 || boundaryMs > now || boundaryMs < now - PRICE_RULES.submitUntilS * 1000) {
    return Response.json({ error: "boundary-closed" }, { status: 409 });
  }
  const already = await demandPrice(db(), net, boundaryMs, browserOf(request) ?? "web");
  return Response.json({ boundaryMs, already }, { headers: { "Cache-Control": "no-store" } });
}
