import { currentDeployment } from "@kakehiki/core";
import { myPositions, myRequests } from "@kakehiki/db";
import { db } from "@/server/db";
import { parseNetwork } from "@/settings/device";

/** How far back "Your calls" reaches for settled calls; unsettled and unpaid ones show whatever their age. */
const SINCE_MS = 24 * 60 * 60 * 1000;
/** Live requests a reloaded page may still be waiting on. */
const REQUESTS_SINCE_S = 10 * 60;
const MAX_POSITIONS = 100;
const ADDRESS = /^0x[0-9a-f]{40}$/;

/**
 * An account's calls: `?net=&owners=0x…,0x…` (its EVM alias and long-zero address, lowercase) gives its positions
 * with their rounds and sell-backs, newest first, and its live requests from the last ten minutes. Public chain data,
 * read from the indexer; nothing here is secret, and nothing is written.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const owners = (params.get("owners") ?? "")
    .split(",")
    .map((o) => o.trim().toLowerCase())
    .filter(Boolean);
  if (owners.length === 0 || owners.length > 3 || !owners.every((o) => ADDRESS.test(o))) {
    return Response.json({ error: "bad-request" }, { status: 400 });
  }
  const version = currentDeployment(net)?.version ?? null;
  if (!version) {
    return Response.json({ positions: [], requests: [] }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const now = Date.now();
    const [positions, requests] = await Promise.all([
      myPositions(db(), net, version, owners, { sinceMs: now - SINCE_MS, limit: MAX_POSITIONS }),
      myRequests(db(), net, version, owners, Math.floor(now / 1000) - REQUESTS_SINCE_S),
    ]);
    return Response.json(
      { positions, requests, readAtMs: now },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("my calls read failed", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
