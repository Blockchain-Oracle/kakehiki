import { AGENT_KINDS, type AgentKind } from "@kakehiki/core";
import { createAgent, isRefusal } from "@/server/agent-actions";
import {
  BOARD_WINDOWS,
  type BoardWindow,
  readAgentIndex,
  readAsks,
  readBoard,
  readMine,
} from "@/server/agents";
import { owners } from "@/server/session";
import { parseNetwork } from "@/settings/device";

const noStore = { "Cache-Control": "no-store" };

/**
 * `?net&kind&window`: a kind's board, ranked (anyone). `?net&list=1`: every listed agent's id, name and kind (the palette). `?net&mine=1`: this browser's signed-in owners' agents on the
 * network and their asks from the last day (the Needs-you strip), or empty lists when nobody is signed in.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  try {
    if (params.get("list")) {
      return Response.json(
        { agents: await readAgentIndex(net) },
        { headers: { "Cache-Control": "public, max-age=60" } },
      );
    }
    if (params.get("mine")) {
      const mine = (await owners()).filter((o) => o.net === net);
      const lists = await Promise.all(mine.map((o) => readMine(net, o.accountId)));
      const agents = lists.flat();
      const asks = await readAsks(agents.map((a) => a.agent.id));
      return Response.json({ owners: mine, agents, asks }, { headers: noStore });
    }
    const kind = (AGENT_KINDS as readonly string[]).includes(params.get("kind") ?? "")
      ? (params.get("kind") as AgentKind)
      : "news_trader";
    const window = (BOARD_WINDOWS as readonly string[]).includes(params.get("window") ?? "")
      ? (params.get("window") as BoardWindow)
      : "season";
    const seasonRaw = Number(params.get("season"));
    const season = Number.isInteger(seasonRaw) && seasonRaw >= 1 ? seasonRaw : null;
    const rows = await readBoard(net, kind, window, season);
    return Response.json(
      { kind, window, season, rows },
      { headers: { "Cache-Control": "public, max-age=15" } },
    );
  } catch (error) {
    console.error("agents read", error);
    return Response.json({ error: "unavailable" }, { status: 503, headers: noStore });
  }
}

/** A new agent from the stepper's draft: written as publishing for the worker to bring onto Hedera. */
export async function POST(request: Request): Promise<Response> {
  const result = await createAgent(await request.json().catch(() => null));
  if (isRefusal(result))
    return Response.json(
      { error: result.error, ...result.params },
      { status: result.status, headers: noStore },
    );
  return Response.json(result, { status: 201, headers: noStore });
}
