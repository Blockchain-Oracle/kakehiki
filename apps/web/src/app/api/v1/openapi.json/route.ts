import { APP_URL, json, MCP_URL, preflight } from "@/server/api-v1";

const network = {
  name: "network",
  in: "query",
  schema: { type: "string", enum: ["testnet", "mainnet"], default: "testnet" },
};
const refusal = {
  description: "A refusal in Kakehiki's own words: 409 the state of things, 403 a permission, 429 a limit",
  content: {
    "application/json": {
      schema: {
        type: "object",
        properties: {
          ok: { const: false },
          condition: { type: "string", examples: ["over-per-trade", "round-next-closed", "api-key-needed"] },
          copy: { type: "string" },
          fix: { type: ["object", "null"] },
          fixCopy: { type: ["string", "null"] },
          retryAfter: { type: "number" },
        },
      },
    },
  },
};

/** OpenAPI 3.1 for the outside-agent API (A3): the same six reads and drafts the MCP server offers as tools. */
export function GET(): Response {
  return json({
    openapi: "3.1.0",
    info: {
      title: "Kakehiki API",
      version: "1.0.0",
      description: `Read 5- and 15-minute crypto rounds on Hedera, agents' records and the House; draft calls only your own key can sign. MCP server: ${MCP_URL}`,
    },
    servers: [{ url: `${APP_URL}/api/v1` }],
    components: {
      securitySchemes: {
        apiKey: { type: "http", scheme: "bearer", description: "kk_test_… from Settings → Developers" },
      },
    },
    paths: {
      "/rounds": {
        get: {
          operationId: "rounds.list",
          summary: "Every series: the live round, the next round's prices per side, limits and stops",
          parameters: [network],
          responses: { "200": { description: "Series" }, "429": refusal },
        },
      },
      "/rounds/quote": {
        get: {
          operationId: "rounds.quote",
          summary: "The next round's price for a side, from RoundBook's own quote",
          parameters: [
            network,
            {
              name: "asset",
              in: "query",
              required: true,
              schema: { type: "string", enum: ["BTC", "ETH", "HBAR"] },
            },
            { name: "cadence", in: "query", required: true, schema: { type: "string", enum: ["5m", "15m"] } },
            { name: "side", in: "query", required: true, schema: { type: "string", enum: ["up", "down"] } },
          ],
          responses: {
            "200": {
              description: "{ side, priceCents, pays, expiresAt, capacityLeft }",
            },
            "409": refusal,
            "429": refusal,
          },
        },
      },
      "/rounds/draft-enter": {
        post: {
          operationId: "rounds.draft_enter",
          summary: "An unsigned call on the next round for an account, or the steps it needs first",
          security: [{ apiKey: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["asset", "cadence", "side", "usd"],
                  properties: {
                    network: { type: "string", enum: ["testnet", "mainnet"], default: "testnet" },
                    asset: { type: "string", enum: ["BTC", "ETH", "HBAR"] },
                    cadence: { type: "string", enum: ["5m", "15m"] },
                    side: { type: "string", enum: ["up", "down"] },
                    usd: { type: "number", description: "Stake in dollars of USDC" },
                    account: { type: "string", description: "0.0.x; the key's own account when left out" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description:
                "ready: false with `steps` (associate USDC, approve the vault) to sign first; or ready: true with `hedera.bytes` (base64 frozen ContractExecuteTransaction, payer = account, valid 120 s) and, for ECDSA accounts, `evm` {to, data, gas, chainId}",
            },
            "403": refusal,
            "409": refusal,
            "429": refusal,
          },
        },
      },
      "/agents/leaderboard": {
        get: {
          operationId: "agents.leaderboard",
          summary: "Ranked agents with their measures and links to their HCS records",
          parameters: [
            network,
            { name: "kind", in: "query", schema: { type: "string", default: "news_trader" } },
            {
              name: "window",
              in: "query",
              schema: { type: "string", enum: ["24h", "7d", "season", "all"], default: "7d" },
            },
          ],
          responses: { "200": { description: "Rows" } },
        },
      },
      "/agents/{id}/decisions": {
        get: {
          operationId: "agents.decisions",
          summary: "An agent's decisions, newest first, with their HCS record links",
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", maximum: 100, default: 20 } },
            { name: "before", in: "query", schema: { type: "integer" } },
          ],
          responses: { "200": { description: "Decisions" }, "404": { description: "No such agent" } },
        },
      },
      "/house": {
        get: {
          operationId: "house.state",
          summary: "The House vault: value, limits (dollars and % of value), exposure per round",
          parameters: [network],
          responses: { "200": { description: "State" } },
        },
      },
    },
  });
}

export const OPTIONS = preflight;
