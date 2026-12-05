import { utcDay } from "@kakehiki/core";
import { houseLedger } from "@/server/house-ledger";
import { parseNetwork } from "@/settings/device";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The first day a ledger can be asked for. */
const FIRST_DAY = "2026-12-01";

/**
 * One UTC day of the House's books (A8): `?net=&day=YYYY-MM-DD` (today when left out). Every call that finished that
 * day with who funded its caller, the fees the House agent earned, what it spent by kind, its top-ups and thinking,
 * and the day's record on its topic. Read from the indexer and the mirror node; nothing is written.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const now = Date.now();
  const day = params.get("day") ?? utcDay(now);
  if (!DAY.test(day) || day < FIRST_DAY || day > utcDay(now)) {
    return Response.json({ error: "bad-request" }, { status: 400 });
  }
  try {
    const ledger = await houseLedger(net, day, now);
    if (!ledger) return Response.json({ error: "no-house" }, { status: 404 });
    return Response.json(ledger, {
      headers: { "Cache-Control": ledger.ledger.final ? "public, max-age=3600" : "public, max-age=30" },
    });
  } catch (error) {
    console.error("ledger read", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
