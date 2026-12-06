import { readBoard } from "@/server/market";
import { parseNetwork } from "@/settings/device";

/**
 * The board for one network (every series' previous, live and next round, the recent seconds, the status row and the
 * latest calls): what the Markets and Series pages refetch when a round turns over or a chain event lands.
 */
export async function GET(request: Request): Promise<Response> {
  const net = parseNetwork(new URL(request.url).searchParams.get("net"));
  try {
    const board = await readBoard(net);
    return Response.json(board, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("board read failed", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
