import { APP_URL, json, MCP_URL, preflight } from "@/server/api-v1";

/** The API's front door: what it offers, where the MCP server is, and how a draft is signed. */
export function GET(): Response {
  return json({
    ok: true,
    name: "Kakehiki API",
    version: "v1",
    about:
      "Read Kakehiki's 5- and 15-minute crypto rounds on Hedera, its agents' leaderboard and decisions, and the House; draft calls that only the calling account's own key can sign. Kakehiki never signs for you.",
    openapi: `${APP_URL}/api/v1/openapi.json`,
    mcp: MCP_URL,
    llms: `${APP_URL}/llms.txt`,
    auth: "Reads are open (per-IP limits). rounds.draft_enter needs `Authorization: Bearer kk_test_…` from Settings → Developers, scoped to one network.",
    endpoints: {
      "rounds.list": "GET /api/v1/rounds?network=testnet",
      "rounds.quote": "GET /api/v1/rounds/quote?network=testnet&asset=BTC&cadence=5m&side=up",
      "rounds.draft_enter": "POST /api/v1/rounds/draft-enter {network, asset, cadence, side, usd, account?}",
      "agents.leaderboard": "GET /api/v1/agents/leaderboard?network=testnet&kind=news_trader&window=7d",
      "agents.decisions": "GET /api/v1/agents/{id}/decisions?limit=20",
      "house.state": "GET /api/v1/house?network=testnet",
    },
    refusals:
      "{ ok: false, condition, copy, fix, fixCopy } with 409 (state), 403 (permission) or 429 (limit); condition ids are Kakehiki's own.",
  });
}

export const OPTIONS = preflight;
