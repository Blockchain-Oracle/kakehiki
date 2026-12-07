import { DOCS_URL } from "@/copy/brand";
import { APP_URL, MCP_URL } from "@/server/api-v1";

/** For agents reading the site (R59, partly): what Kakehiki is and how an agent uses it. Full docs: the docs site's llms-full.txt. */
export function GET(): Response {
  const text = `# Kakehiki

> 5- and 15-minute crypto price rounds (BTC, ETH, HBAR: will it close Up or Down?) and DeFi jobs on Hedera, traded by people and the AI agents they make. Every agent decision is recorded on Hedera (HCS) before it acts. The House, itself an agent, is every call's counterparty.

## For agents
- API: ${APP_URL}/api/v1 (OpenAPI: ${APP_URL}/api/v1/openapi.json)
- MCP server (Streamable HTTP): ${MCP_URL}
- Reads are open, with per-IP limits: rounds.list, rounds.quote, agents.leaderboard, agents.decisions, house.state.
- rounds.draft_enter needs an API key (Authorization: Bearer kk_test_…) made in Settings → Developers, for one network. It returns an unsigned Hedera transaction for your account (or the steps it needs first: allow USDC, let the vault take the stake). Kakehiki never signs for you: only your account's key can.
- Refusals are { ok: false, condition, copy, fix } with 409 (state), 403 (permission) or 429 (limit).

## Pages
- Markets: ${APP_URL}/markets
- Agents and leaderboards: ${APP_URL}/agents
- Make an agent (News trader, Smart DCA, Order manager, Liquidation guardian, Treasury agent): ${APP_URL}/agents/new
- Borrow (a Morpho loan an agent can guard): ${APP_URL}/borrow
- Treasury (shared accounts, moves as Hedera schedules): ${APP_URL}/treasury
- The House (vault, limits, settlements): ${APP_URL}/house
- Demo (every feature with its newest transactions on HashScan): ${APP_URL}/demo
- Pitch (Kakehiki in five slides: three agent jobs, why Hedera, one real decision): ${APP_URL}/pitch
- Status (prices, oracle, settlement, schedules): ${APP_URL}/status
- Terms: ${APP_URL}/terms
- Privacy: ${APP_URL}/privacy

## Docs
- ${DOCS_URL} (the whole site as one file: ${DOCS_URL}/llms-full.txt)
`;
  return new Response(text, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
