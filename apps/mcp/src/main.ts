import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { AGENT_KINDS, ASSETS, CADENCES, type Cadence, NETWORKS } from "@kakehiki/core";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

/**
 * Kakehiki's MCP server (A3, surfaces/away-api-and-record.md): six tools over the public API v1, for someone else's
 * agent to read the 5- and 15-minute rounds, the agents' leaderboard and decisions and the House, and to draft a call
 * that only its own account's key can sign. Stateless Streamable HTTP: a new server and transport per request, JSON
 * answers, no sessions. It holds no key and signs nothing; a draft carries the caller's own `Authorization` header to
 * the API, and reads name their caller so each MCP client gets its own rate limit.
 */

const APP_URL = (process.env.KAKEHIKI_APP_URL ?? "https://kakehiki.84.46.247.92.sslip.io").replace(/\/$/, "");
const API = `${APP_URL}/api/v1`;
const PORT = Number(process.env.PORT ?? 8080);
const RELAY_SECRET = process.env.KAKEHIKI_RELAY_SECRET ?? "";
const MAX_BODY_BYTES = 256 * 1024;
const VERSION = "1.0.0";
const BOARD_WINDOWS = ["24h", "7d", "season", "all"] as const;

const INSTRUCTIONS = [
  "Kakehiki runs 5- and 15-minute price rounds on BTC, ETH and HBAR on Hedera: a call says the price ends Up or Down,",
  "and a winning call pays its stake divided by the price paid. Its AI agents log every decision on Hedera before acting.",
  "Start with rounds_list or rounds_quote (no key needed). To trade, rounds_draft_enter returns an unsigned Hedera",
  "transaction (base64) and, for ECDSA accounts, the same call as an EVM transaction; sign it with that account's own key",
  "and submit it yourself. Drafting needs an API key from Settings → Developers in the app, sent as",
  "`Authorization: Bearer kk_test_…` on this MCP connection. A refusal comes back as { ok: false, condition, copy, fix }:",
  "say `copy` to the person and follow `fix`.",
].join(" ");

const network = z.enum(NETWORKS).default("testnet").describe("testnet or mainnet; Testnet uses test money");
const asset = z.enum(ASSETS).describe("BTC, ETH or HBAR");
const cadence = z
  .enum(Object.keys(CADENCES) as [Cadence, ...Cadence[]])
  .describe("5m or 15m: how long each round runs");
const side = z.enum(["up", "down"]).describe("up: the price ends above where the round started; down: below");

/** The API's answer as the tool's result; a refusal or failure is marked as an error with the API's own words. */
async function forward(
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; authorization?: string | null; client: string },
) {
  const headers: Record<string, string> = { accept: "application/json", "x-kakehiki-client": init.client };
  if (RELAY_SECRET) headers["x-kakehiki-relay"] = RELAY_SECRET;
  if (init.authorization) headers.authorization = init.authorization;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  let status = 0;
  let text: string;
  try {
    const response = await fetch(`${API}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(20_000),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    text = JSON.stringify({ ok: false, error: `Kakehiki's API didn't answer: ${String(error)}` });
  }
  let pretty = text;
  try {
    pretty = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    // Not JSON: passed on as it came.
  }
  return { content: [{ type: "text" as const, text: pretty }], isError: status < 200 || status >= 300 };
}

const query = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
  return q.toString();
};

/** One server per request: its tools close over that request's caller and Authorization header. */
function serverFor(authorization: string | null, client: string): McpServer {
  const server = new McpServer(
    { name: "kakehiki", title: "Kakehiki", version: VERSION },
    { instructions: INSTRUCTIONS },
  );
  const read = { readOnlyHint: true, openWorldHint: true } as const;

  server.registerTool(
    "rounds_list",
    {
      title: "Rounds",
      description:
        "Every series (BTC, ETH, HBAR × 5m, 15m) on a network: the live round with its start price and time left, and the next round with both sides' prices and what a $1 call pays.",
      inputSchema: { network },
      annotations: read,
    },
    ({ network: net }) => forward(`/rounds?${query({ network: net })}`, { client }),
  );

  server.registerTool(
    "rounds_quote",
    {
      title: "Quote a call",
      description:
        "The next round's price for one side, read from the RoundBook contract's own quote: price in cents, what $1 pays, and how much the House can still take on that side.",
      inputSchema: { network, asset, cadence, side },
      annotations: read,
    },
    (args) =>
      forward(
        `/rounds/quote?${query({ network: args.network, asset: args.asset, cadence: args.cadence, side: args.side })}`,
        {
          client,
        },
      ),
  );

  server.registerTool(
    "rounds_draft_enter",
    {
      title: "Draft a call",
      description:
        "Drafts a call on the next round for an account, unsigned: any steps it needs first (associate USDC, allow the House vault), then the call as a frozen Hedera transaction in base64 and, for ECDSA accounts, as an EVM transaction. Only that account's own key can sign it; Kakehiki never signs. Needs an API key (Authorization: Bearer kk_test_…) for the same network.",
      inputSchema: {
        network,
        asset,
        cadence,
        side,
        usd: z.number().positive().describe("The stake in US dollars of USDC, e.g. 1 for $1.00"),
        account: z
          .string()
          .regex(/^\d+\.\d+\.\d+$/)
          .optional()
          .describe("The Hedera account (0.0.x) the call is for; the API key's own account when left out"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    (args) =>
      forward("/rounds/draft-enter", {
        method: "POST",
        body: args,
        authorization,
        client,
      }),
  );

  server.registerTool(
    "agents_leaderboard",
    {
      title: "Agents leaderboard",
      description:
        "The agents' board for one kind, ranked as the app ranks them (a News trader by return, then calibration, drawdown and win rate), with each agent's Hedera topic for its decision records.",
      inputSchema: {
        network,
        kind: z.enum(AGENT_KINDS).default("news_trader").describe("Which kind of agent"),
        window: z.enum(BOARD_WINDOWS).default("7d").describe("24h, 7d, the season, or all time"),
      },
      annotations: read,
    },
    (args) =>
      forward(
        `/agents/leaderboard?${query({ network: args.network, kind: args.kind, window: args.window })}`,
        {
          client,
        },
      ),
  );

  server.registerTool(
    "agent_decisions",
    {
      title: "An agent's decisions",
      description:
        "An agent's decisions, newest first, as its Hedera (HCS) records say them: what it saw, what it chose and why, each logged before it acted, with the record's sequence number to check on a mirror node.",
      inputSchema: {
        agentId: z.uuid().describe("The agent's id, from agents_leaderboard"),
        limit: z.number().int().min(1).max(100).default(20),
        before: z.number().int().positive().optional().describe("Only decisions before this one's number"),
      },
      annotations: read,
    },
    (args) =>
      forward(`/agents/${args.agentId}/decisions?${query({ limit: args.limit, before: args.before })}`, {
        client,
      }),
  );

  server.registerTool(
    "house_state",
    {
      title: "The House",
      description:
        "The House that takes the other side of every call: its vault, what it can still take per round and side, and its own decision log on Hedera.",
      inputSchema: { network },
      annotations: read,
    },
    ({ network: net }) => forward(`/house?${query({ network: net })}`, { client }),
  );

  return server;
}

/** The caller as Traefik saw it (the last X-Forwarded-For entry, which a caller can't write), hashed. */
function clientOf(req: IncomingMessage): string {
  const forwarded = String(req.headers["x-forwarded-for"] ?? "")
    .split(",")
    .at(-1)
    ?.trim();
  const ip = forwarded || req.socket.remoteAddress || "unknown";
  return createHash("sha256").update(`${RELAY_SECRET}:${ip}`).digest("hex").slice(0, 32);
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, accept, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "mcp-session-id",
};

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...CORS });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error("too large");
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const rpcError = (code: number, message: string) => ({ jsonrpc: "2.0", error: { code, message }, id: null });

const http = createServer(async (req, res) => {
  const path = (req.url ?? "/").split("?")[0];
  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS);
    res.end();
    return;
  }
  if (path === "/health") return send(res, 200, { ok: true, version: VERSION });
  if (path === "/" && req.method === "GET")
    return send(res, 200, {
      name: "Kakehiki MCP server",
      mcp: "/mcp",
      transport: "Streamable HTTP, stateless, JSON answers",
      tools: [
        "rounds_list",
        "rounds_quote",
        "rounds_draft_enter",
        "agents_leaderboard",
        "agent_decisions",
        "house_state",
      ],
      api: API,
      guide: `${APP_URL}/llms.txt`,
    });
  if (path !== "/mcp") return send(res, 404, { error: "not found" });
  // Stateless: nothing to stream or end on GET or DELETE.
  if (req.method !== "POST")
    return send(res, 405, rpcError(-32000, "Method not allowed: POST JSON-RPC to /mcp"));

  let body: unknown;
  try {
    body = await readBody(req);
  } catch {
    return send(res, 400, rpcError(-32700, "Parse error"));
  }
  const authorization = typeof req.headers.authorization === "string" ? req.headers.authorization : null;
  const server = serverFor(authorization, clientOf(req));
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  } catch (error) {
    console.error("[mcp]", error);
    if (!res.headersSent) send(res, 500, rpcError(-32603, "Internal server error"));
  }
});

http.listen(PORT, () => console.log(`[mcp] listening on :${PORT}, API ${API}`));

const stop = () => http.close(() => process.exit(0));
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
