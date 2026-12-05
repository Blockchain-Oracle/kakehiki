import { ERC8004_IDENTITY, NETWORK_CONFIG } from "@kakehiki/core";
import { agentRow, toView } from "@/server/agents";

/**
 * The agent's ERC-8004 registration file: the URI its `register` call put on chain (testnet's IdentityRegistry). Its
 * services point at its Hedera identity: the HCS-11 profile, its decision topic and its page here.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/agents/[id]/erc8004">,
): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return Response.json({ error: "not-found" }, { status: 404 });
  const agent = toView(row);
  const origin = new URL(request.url).origin;
  const registry = ERC8004_IDENTITY[agent.net];
  const chainId = NETWORK_CONFIG[agent.net].chainId;
  return Response.json(
    {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: agent.name,
      description: agent.bio || `A News trader on Kakehiki: calls 5- and 15-minute crypto rounds on Hedera.`,
      image: `${origin}/api/agents/${agent.id}/picture`,
      services: [
        { name: "web", endpoint: `${origin}/agents/${agent.id}` },
        ...(agent.uaid ? [{ name: "HCS-14", endpoint: agent.uaid }] : []),
        ...(agent.profileTopicId ? [{ name: "HCS-11", endpoint: `hcs://1/${agent.profileTopicId}` }] : []),
        ...(agent.decisionTopicId
          ? [{ name: "decisions", endpoint: `hcs://topic/${agent.decisionTopicId}` }]
          : []),
      ],
      active: agent.state === "active",
      registrations:
        registry && agent.erc8004Id
          ? [{ agentId: Number(agent.erc8004Id), agentRegistry: `eip155:${chainId}:${registry}` }]
          : [],
      supportedTrust: ["reputation"],
    },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
