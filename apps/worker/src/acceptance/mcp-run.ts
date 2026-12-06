/**
 * S08 acceptance, "an MCP client drafts a trade that a key signs": an outside agent's whole path on the deployed
 * product, with nothing of ours in between but the public surfaces.
 *
 * 1. The trader proves it owns its account (the app's signed challenge) and makes an API key, as Settings → Developers
 *    does (POST /api/keys).
 * 2. Over the MCP server (Streamable HTTP, stateless): initialize, tools/list, rounds_quote, then rounds_draft_enter
 *    with the key as `Authorization: Bearer`.
 * 3. Any steps the draft asks for first (associate USDC, allow the vault) are signed with the trader's key and sent,
 *    and the call is drafted again.
 * 4. The draft is decoded before it is signed (what it calls, who pays), signed with the trader's own key and sent.
 * 5. The mirror node shows it succeeded. The key is revoked, and a draft with it is refused.
 *
 * Writes context/acceptance/runs/mcp-<UTC>.md. Needs KAKEHIKI_TRADER_TESTNET_ACCOUNT/KEY in the environment.
 */
import {
  Client,
  ContractExecuteTransaction,
  PrivateKey,
  Transaction,
  TransactionId,
} from "@hiero-ledger/sdk";
import { currentDeployment, NETWORK_CONFIG } from "@kakehiki/core";
import { privateKeyToAccount } from "viem/accounts";
import { writeRun } from "./report";

const NET = "testnet" as const;
const config = NETWORK_CONFIG[NET];
const APP = (process.env.KAKEHIKI_APP_URL ?? "https://kakehiki.84.46.247.92.sslip.io").replace(/\/$/, "");
const MCP = (process.env.KAKEHIKI_MCP_URL ?? "https://mcp.kakehiki.84.46.247.92.sslip.io").replace(/\/$/, "");
const ASSET = (process.env.MCP_RUN_ASSET ?? "BTC") as "BTC" | "ETH" | "HBAR";
const SIDE = (process.env.MCP_RUN_SIDE ?? "up") as "up" | "down";
const USD = Number(process.env.MCP_RUN_USD ?? "0.5");
/** Checks every refusal and the key's life without sending a call (for an account without the USDC to stake). */
const SKIP_CALL = process.env.MCP_RUN_SKIP_CALL === "1";

const accountId = process.env.KAKEHIKI_TRADER_TESTNET_ACCOUNT;
const rawKey = process.env.KAKEHIKI_TRADER_TESTNET_KEY?.replace(/^0x/, "");
if (!accountId || !rawKey) throw new Error("KAKEHIKI_TRADER_TESTNET_ACCOUNT/KEY are not set");
const hederaKey = PrivateKey.fromStringECDSA(rawKey);
const evmAccount = privateKeyToAccount(`0x${rawKey}`);
const client = Client.forTestnet().setOperator(accountId, hederaKey).setMaxAttempts(30);

const startedS = Math.floor(Date.now() / 1000);
const lines: string[] = [
  `# MCP acceptance run · ${new Date().toISOString()}`,
  "",
  `App ${APP} · MCP ${MCP} · account ${accountId} · ${ASSET} ${SIDE} $${USD.toFixed(2)} on the next 5-minute round`,
  "",
];
const log = (line: string) => {
  lines.push(line);
  console.log(line);
};
const hashscanTx = (id: string) => `${config.hashscanUrl}/transaction/${id}`;

// ── 1. Sign in and make a key ───────────────────────────────────────────────────────────────────────────────────
async function signIn(): Promise<string> {
  const ch = (await (
    await fetch(`${APP}/api/session/challenge`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ net: NET, accountId }),
    })
  ).json()) as { message: string; ticket: string };
  const signature = await evmAccount.signMessage({ message: ch.message });
  const res = await fetch(`${APP}/api/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: ch.message, ticket: ch.ticket, method: "evm", signature }),
  });
  if (!res.ok) throw new Error(`sign-in refused: ${res.status} ${await res.text()}`);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  log(
    `1. Signed in as ${accountId} with a signed challenge (EVM signature, checked against the mirror node).`,
  );
  return cookie;
}

async function makeKey(cookie: string): Promise<{ key: string; id: string; prefix: string }> {
  const res = await fetch(`${APP}/api/keys`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ net: NET, account: accountId, name: "MCP acceptance run" }),
  });
  if (res.status !== 201) throw new Error(`key refused: ${res.status} ${await res.text()}`);
  const made = (await res.json()) as { key: string; view: { id: string; prefix: string } };
  log(`   API key made: ${made.view.prefix}… (shown once; the server keeps only its hash).`);
  return { key: made.key, id: made.view.id, prefix: made.view.prefix };
}

// ── 2. MCP ──────────────────────────────────────────────────────────────────────────────────────────────────────
let rpcId = 0;
async function mcp(method: string, params: unknown, bearer: string | null = null): Promise<unknown> {
  const res = await fetch(`${MCP}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  const body = (await res.json()) as { result?: unknown; error?: { message: string } };
  if (body.error) throw new Error(`MCP ${method}: ${body.error.message}`);
  return body.result;
}

async function tool(name: string, args: Record<string, unknown>, bearer: string | null = null) {
  const result = (await mcp("tools/call", { name, arguments: args }, bearer)) as {
    isError?: boolean;
    content: { type: string; text: string }[];
  };
  const text = result.content[0]?.text ?? "";
  return { isError: !!result.isError, body: JSON.parse(text) as Record<string, unknown> };
}

interface Draft {
  bytes: string;
  transactionId: string;
  validUntil: number;
}

// ── 3–4. Sign and send what the draft asks for ──────────────────────────────────────────────────────────────────
async function signAndSend(label: string, draft: Draft): Promise<string> {
  const tx = Transaction.fromBytes(Buffer.from(draft.bytes, "base64"));
  const payer = tx.transactionId?.accountId?.toString();
  if (payer !== accountId) throw new Error(`${label}: the draft's payer is ${payer}, not ${accountId}`);
  if (tx instanceof ContractExecuteTransaction) {
    const book = currentDeployment(NET)?.contracts.RoundBook?.id;
    const target = tx.contractId?.toString();
    if (book && target !== book)
      throw new Error(`${label}: the draft calls ${target}, not the RoundBook ${book}`);
    log(
      `   Decoded before signing: ContractExecute on ${target} (RoundBook), paid by ${payer}, gas ${tx.gas}.`,
    );
  } else log(`   Decoded before signing: ${tx.constructor.name}, paid by ${payer}.`);
  const signed = await tx.sign(hederaKey);
  const response = await signed.execute(client);
  const receipt = await response.getReceipt(client);
  const id = response.transactionId.toString();
  log(`   ${label}: ${receipt.status.toString()} · ${hashscanTx(id)}`);
  return id;
}

async function mirrorResult(id: string): Promise<string> {
  const tid = TransactionId.fromString(id);
  const path = `${tid.accountId?.toString()}-${tid.validStart?.seconds.toString()}-${String(tid.validStart?.nanos.toString()).padStart(9, "0")}`;
  for (let i = 0; i < 20; i += 1) {
    const res = await fetch(`${config.mirrorUrl}/api/v1/transactions/${path}`);
    if (res.ok) {
      const body = (await res.json()) as { transactions?: { result: string; name: string }[] };
      const t = body.transactions?.[0];
      if (t) return `${t.name} ${t.result}`;
    }
    await new Promise((r) => setTimeout(r, 2_000));
  }
  return "not on the mirror yet";
}

/** The run's key and sign-in, so a failed run still revokes the key it made. */
let made: { cookie: string; id: string } | null = null;
const revoke = (m: { cookie: string; id: string }) =>
  fetch(`${APP}/api/keys/${m.id}?net=${NET}&account=${accountId}`, {
    method: "DELETE",
    headers: { cookie: m.cookie },
  });

async function main(): Promise<void> {
  const cookie = await signIn();
  const key = await makeKey(cookie);
  made = { cookie, id: key.id };

  const init = (await mcp("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "kakehiki-acceptance", version: "1" },
  })) as { serverInfo: { name: string; version: string } };
  const tools = (await mcp("tools/list", {})) as { tools: { name: string }[] };
  log(
    `2. MCP ${init.serverInfo.name} ${init.serverInfo.version}: ${tools.tools.map((t) => t.name).join(", ")}.`,
  );
  const quote = await tool("rounds_quote", { network: NET, asset: ASSET, cadence: "5m", side: SIDE });
  log(
    `   rounds_quote: ${ASSET} ${SIDE} at ${quote.body.priceCents}¢, $1 pays $${quote.body.pays}, House room $${quote.body.capacityLeft}.`,
  );
  const noKey = await tool("rounds_draft_enter", {
    network: NET,
    asset: ASSET,
    cadence: "5m",
    side: SIDE,
    usd: USD,
  });
  log(`   rounds_draft_enter without a key: refused (${noKey.body.condition}): "${noKey.body.copy}".`);

  const args = { network: NET, asset: ASSET, cadence: "5m", side: SIDE, usd: USD };
  const house = await tool("house_state", { network: NET });
  const cap = (house.body.limits as { perTradeUsd: number }).perTradeUsd;
  const over = await tool("rounds_draft_enter", { ...args, usd: Math.ceil((cap + 1) * 100) / 100 }, key.key);
  log(
    `   Over the House's per-trade cap ($${cap.toFixed(2)}): refused (${over.body.condition}): "${over.body.copy}".`,
  );
  if (SKIP_CALL) {
    const revoked = await revoke(made);
    made = null;
    const after = await tool("rounds_draft_enter", args, key.key);
    log(
      `   Key ${key.prefix}… revoked (${revoked.status}); a draft with it now: ${after.body.ok ? "accepted (wrong)" : `refused (${after.body.condition})`}.`,
    );
    writeRun("mcp", startedS, lines);
    return;
  }
  let draft = await tool("rounds_draft_enter", args, key.key);
  for (let round = 0; round < 2 && draft.body.ok && draft.body.ready === false; round += 1) {
    log("3. The draft asks for steps first:");
    for (const step of draft.body.steps as { step: string; copy: string; hedera: Draft }[]) {
      log(`   ${step.step}: "${step.copy}"`);
      const id = await signAndSend(step.step, step.hedera);
      // As the draft's `next` says: the draft reads a mirror node, so wait for the step to show there first.
      log(`   Mirror node: ${await mirrorResult(id)}.`);
    }
    draft = await tool("rounds_draft_enter", args, key.key);
  }
  if (draft.isError || !draft.body.ok) throw new Error(`draft refused: ${JSON.stringify(draft.body)}`);
  const hedera = draft.body.hedera as Draft | undefined;
  if (!hedera) throw new Error(`draft has no transaction: ${JSON.stringify(draft.body).slice(0, 400)}`);
  const terms = draft.body.terms as { priceCents: number; pays: number };
  const round = draft.body.round as { startMs: number };
  log(
    `4. Drafted with the key: ${ASSET} ${SIDE} $${USD.toFixed(2)} at ${terms.priceCents}¢ (pays $${terms.pays}) on the round starting ${new Date(round.startMs).toISOString()}; an EVM form too: ${draft.body.evm ? "yes" : "no"}.`,
  );
  const sent = await signAndSend("Call", hedera);
  log(`5. Mirror node: ${await mirrorResult(sent)}.`);

  const revoked = await revoke(made);
  made = null;
  const after = await tool("rounds_draft_enter", args, key.key);
  log(
    `   Key ${key.prefix}… revoked (${revoked.status}); a draft with it now: ${after.body.ok ? "accepted (wrong)" : `refused (${after.body.condition})`}.`,
  );
  if (after.body.ok) throw new Error("a revoked key still drafts");
  writeRun("mcp", startedS, lines);
}

main()
  .catch(async (error) => {
    log(`FAILED: ${error instanceof Error ? error.message : String(error)}`);
    if (made) log(`   The run's key revoked: ${(await revoke(made)).status}.`);
    writeRun("mcp", startedS, lines);
    process.exitCode = 1;
  })
  .finally(() => client.close());
