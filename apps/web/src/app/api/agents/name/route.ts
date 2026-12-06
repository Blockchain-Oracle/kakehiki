import { AGENT_RULES } from "@kakehiki/core";
import { nameTaken } from "@/server/agents";
import { parseNetwork } from "@/settings/device";

/** `?net&name`: whether an agent name is free on the network (names are unique per network, case ignored). */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const name = (params.get("name") ?? "").trim();
  if (name.length < AGENT_RULES.nameMin || name.length > AGENT_RULES.nameMax)
    return Response.json({ error: "bad-request" }, { status: 400 });
  return Response.json({ taken: await nameTaken(net, name) }, { headers: { "Cache-Control": "no-store" } });
}
