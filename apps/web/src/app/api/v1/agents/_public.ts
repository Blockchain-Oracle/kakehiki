import { NETWORK_CONFIG } from "@kakehiki/core";
import type { AgentView } from "@/server/agents";
import { APP_URL } from "@/server/api-v1";

/** An agent as the public sees it: identity and where its records are on Hedera; never its owner's instructions. */
export function publicAgent(a: AgentView) {
  const hashscan = NETWORK_CONFIG[a.net].hashscanUrl;
  return {
    id: a.id,
    network: a.net,
    name: a.name,
    kind: a.kind,
    house: a.isHouse,
    state: a.state,
    autonomy: a.autonomy,
    account: a.accountId,
    evmAddress: a.evmAddress,
    uaid: a.uaid,
    erc8004Id: a.erc8004Id,
    decisionTopic: a.decisionTopicId,
    profileTopic: a.profileTopicId,
    page: `${APP_URL}/agents/${a.id}`,
    records: a.decisionTopicId ? `${hashscan}/topic/${a.decisionTopicId}` : null,
  };
}
