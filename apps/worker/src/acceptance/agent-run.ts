/**
 * S01 acceptance #10: an agent trades for its owner through `AgentPolicy`, from its own Hedera account. The agent
 * account's key is ThresholdKey(1 of {agent key, owner key}) (PLAN §2), so it has no EVM alias: it calls the book
 * with real `ContractExecute` transactions signed by its own key, and the contract sees its long-zero address.
 * The owner's USDC moves only through the owner's allowance to the vault.
 * - the owner (the trader) sets the agent's limits: 0.40 a trade, 0.60 a day, BTC and ETH, 5-minute rounds;
 * - the agent enters the next lane for its owner; the position is the owner's, the agent named on it;
 * - over the trade cap, over the day's budget, the wrong asset, the wrong round length: each refused;
 * - the agent asks for a live entry and the owner revokes it at once, alone, from their own key: the request
 *   escrowed before the revoke is still filled (D42), and every call after it is refused (one sent for real);
 * - limits that expired yesterday: refused.
 * The agent account is created once, from the operator, with 5 test HBAR (Abu's yes, 5 Dec); its key is written to
 * the secrets file before the account exists and never printed.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; . ~/.secrets/kakehiki/roles-testnet.env; set +a
 *   cd apps/worker && pnpm exec tsx src/acceptance/agent-run.ts
 */
import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  KeyList,
  PrivateKey,
} from "@hiero-ledger/sdk";
import {
  ASSETS,
  agentPolicyAbi,
  type EntityId,
  entityIdToEvmAddress,
  MARKET,
  roundBookAbi,
  usd,
} from "@kakehiki/core";
import { accountInfo, publicClient, untilMirrored } from "@kakehiki/hedera";
import { bytesToHex, decodeEventLog, encodeFunctionData, type Hex, hexToBytes } from "viem";
import { Desk, dollars, type Held, S, share, sleep, utc } from "./desk";
import { Ledger, scopeOf, writeRun } from "./report";

const NETWORK = "testnet" as const;
const FIVE = 300;
const DAY_S = 86_400;
const MAX_ATTEMPTS = 30;
const LIMITS = { perTrade: usd(0.4), perDay: usd(0.6), assets: 0b011, cadences: 0b01 } as const;

const desk = Desk.fromEnv(NETWORK);
const book = desk.contracts.RoundBook.address as Hex;
const policy = desk.contracts.AgentPolicy.address as Hex;
const traderKey = process.env.KAKEHIKI_TRADER_TESTNET_KEY;
const operatorId = process.env.HEDERA_TESTNET_OPERATOR_ID;
const operatorKey = process.env.HEDERA_TESTNET_OPERATOR_KEY;
if (!traderKey || !operatorId || !operatorKey)
  throw new Error("The trader's and the operator's keys must be set");
const ownerKey = PrivateKey.fromStringECDSA(traderKey.replace(/^0x/, ""));
const checks: string[] = [];
const check = (ok: boolean, what: string) => {
  checks.push(`- ${ok ? "PASS" : "FAIL"}: ${what}`);
  console.log(`${utc(Date.now())} ${ok ? "PASS" : "FAIL"}: ${what}`);
};
const startedMs = Date.now();

// 0. The agent's own account, made once.
const secrets = join(homedir(), ".secrets", "kakehiki", "roles-testnet.env");
let agentId = process.env.KAKEHIKI_AGENT_TESTNET_ACCOUNT as EntityId | undefined;
let agentKeyHex = process.env.KAKEHIKI_AGENT_TESTNET_KEY;
if (!agentId || !agentKeyHex) {
  process.umask(0o077);
  const key = PrivateKey.generateECDSA();
  agentKeyHex = `0x${key.toStringRaw()}`;
  appendFileSync(secrets, `KAKEHIKI_AGENT_TESTNET_KEY=${agentKeyHex}\n`, { mode: 0o600 });
  const funder = Client.forTestnet()
    .setOperator(AccountId.fromString(operatorId), PrivateKey.fromStringECDSA(operatorKey.replace(/^0x/, "")))
    .setMaxAttempts(MAX_ATTEMPTS);
  const created = await new AccountCreateTransaction()
    .setKeyWithoutAlias(KeyList.of(key.publicKey, ownerKey.publicKey).setThreshold(1))
    .setInitialBalance(new Hbar(5))
    .setAccountMemo("kakehiki agent (S01 run)")
    .execute(funder);
  const receipt = await created.getReceipt(funder);
  funder.close();
  if (!receipt.accountId) throw new Error(`AccountCreate returned no account (${receipt.status.toString()})`);
  agentId = receipt.accountId.toString() as EntityId;
  appendFileSync(secrets, `KAKEHIKI_AGENT_TESTNET_ACCOUNT=${agentId}\n`, { mode: 0o600 });
  console.log(
    `agent account ${agentId}, key 1 of {agent, owner ${desk.accountId}}, 5 HBAR · ${created.transactionId}`,
  );
  await untilMirrored(`account ${agentId}`, () => accountInfo(NETWORK, agentId as EntityId));
}
const agent = entityIdToEvmAddress(agentId);
const agentClient = Client.forTestnet()
  .setOperator(AccountId.fromString(agentId), PrivateKey.fromStringECDSA(agentKeyHex.replace(/^0x/, "")))
  .setMaxAttempts(MAX_ATTEMPTS);
/** The owner on Hedera's own API, for the revoke that must follow the agent's request on the same node. */
const ownerClient = Client.forTestnet()
  .setOperator(AccountId.fromString(desk.accountId), ownerKey)
  .setMaxAttempts(MAX_ATTEMPTS);
const ABIS = [...roundBookAbi, ...agentPolicyAbi];
const ledger = new Ledger(desk);
ledger.name(agent, "agent");

interface AgentTx {
  sender: "agent" | "owner";
  label: string;
  transactionId: string;
  status: string;
  gasUsed: bigint;
  feeHbar: number;
  consensus: string;
  hash: Hex;
  error: string | null;
  logs: { eventName?: string; args?: unknown }[];
}
const agentTxs: AgentTx[] = [];
/** Gas for a call the relay says will revert, sent anyway to show the refusal on chain: Hedera charges 80% of it. */
const REVERT_GAS = 150_000n;

/**
 * One `ContractExecute` signed by the agent's own key (or the owner's); gas from the relay's estimate plus 25%.
 * `node` pins it to one consensus node, so two calls sent there in turn reach consensus in that order.
 */
async function hapiSubmit(
  sender: AgentTx["sender"],
  label: string,
  contract: "RoundBook" | "AgentPolicy",
  functionName: "enterFor" | "requestEnterFor" | "revoke",
  args: readonly unknown[],
  node?: AccountId,
) {
  const data = encodeFunctionData({ abi: ABIS, functionName, args } as never);
  const to = desk.contracts[contract].address as Hex;
  const from = sender === "agent" ? agent : desk.address;
  let gas = REVERT_GAS;
  try {
    gas = ((await publicClient(NETWORK).estimateGas({ account: from, to, data })) * 125n) / 100n;
  } catch {
    // Sent anyway: the run means to show this refusal on chain.
  }
  const tx = new ContractExecuteTransaction()
    .setContractId(ContractId.fromString(desk.contracts[contract].id))
    .setGas(Number(gas))
    .setFunctionParameters(hexToBytes(data));
  if (node) tx.setNodeAccountIds([node]);
  const client = sender === "agent" ? agentClient : ownerClient;
  return { sender, label, client, response: await tx.execute(client) };
}

async function hapiResult(submitted: Awaited<ReturnType<typeof hapiSubmit>>): Promise<AgentTx> {
  const record = await submitted.response
    .getRecordQuery()
    .setValidateReceiptStatus(false)
    .execute(submitted.client);
  const result = record.contractFunctionResult;
  const tx: AgentTx = {
    sender: submitted.sender,
    label: submitted.label,
    transactionId: submitted.response.transactionId.toString(),
    status: record.receipt.status.toString(),
    gasUsed: BigInt(result?.gasUsed.toString() ?? "0"),
    feeHbar: Number(record.transactionFee.toTinybars().toString()) / 1e8,
    consensus: record.consensusTimestamp.toString(),
    /** The mirror's and HashScan's 32-byte form of the transaction hash. */
    hash: bytesToHex(record.transactionHash.slice(0, 32)),
    error: result?.errorMessage ?? null,
    logs: (result?.logs ?? []).flatMap((log) => {
      try {
        const [first, ...rest] = log.topics.map((t) => bytesToHex(t));
        if (!first) return [];
        return [decodeEventLog({ abi: ABIS, data: bytesToHex(log.data), topics: [first, ...rest] })];
      } catch {
        return [];
      }
    }),
  };
  agentTxs.push(tx);
  console.log(
    `${utc(Date.now())} ${tx.sender} ${tx.label}: ${tx.status} · gas ${tx.gasUsed} · ${tx.consensus} · ${tx.transactionId}`,
  );
  return tx;
}

/** Reads until `done` holds (the mirror has caught up) or 30 s pass; returns the last read either way. */
async function until<T>(what: string, read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  const deadline = Date.now() + 30 * S;
  for (;;) {
    const value = await read();
    if (done(value) || Date.now() > deadline) {
      if (!done(value)) console.log(`${utc(Date.now())} still waiting for ${what} after 30 s`);
      return value;
    }
    await sleep(S);
  }
}

const refusal = (functionName: "enterFor" | "requestEnterFor", args: readonly unknown[]) =>
  desk.simulate({ address: book, abi: roundBookAbi, functionName, args } as never, agent);

async function setLimits(expiresDay: number) {
  await desk.send(`set agent ${agentId} limits`, {
    address: policy,
    abi: agentPolicyAbi,
    functionName: "set",
    args: [agent, LIMITS.perTrade, LIMITS.perDay, LIMITS.assets, LIMITS.cadences, expiresDay],
  });
}

const usdcBefore = await desk.usdcBalance();
await desk.allowVault(50_000_000n);
const today = Math.floor(Date.now() / S / DAY_S);
await setLimits(today + 1);

// 1. The next lane, with refusals checked against the same round first.
const nowS = Math.floor(Date.now() / S);
let B = Math.ceil(nowS / FIVE) * FIVE;
if (B - nowS < 50) B += FIVE;
await sleep((B - 45) * S - Date.now());
const BTC = ASSETS.indexOf("BTC");
const stake = usd(0.3);
const enterArgs = (asset: number, cadence: number, amount: bigint) =>
  [
    desk.address,
    asset,
    BigInt(cadence),
    BigInt(cadence === FIVE ? B : Math.ceil(B / 900) * 900),
    true,
    amount,
    0n,
  ] as const;
const overTrade = await refusal("enterFor", enterArgs(BTC, FIVE, usd(0.5)));
const wrongAsset = await refusal("enterFor", enterArgs(ASSETS.indexOf("HBAR"), FIVE, stake));
const wrongCadence = await refusal("enterFor", enterArgs(BTC, 900, stake));
check(overTrade === "AgentOverPerTrade", `0.50 over the 0.40 trade cap: refused (${overTrade})`);
check(wrongAsset === "AgentWrongAsset", `HBAR, not allowed: refused (${wrongAsset})`);
check(wrongCadence === "AgentWrongCadence", `a 15-minute round, not allowed: refused (${wrongCadence})`);

const held: Held[] = [];
const ownerBefore = await desk.usdcBalance();
const entered = await hapiResult(
  await hapiSubmit("agent", "enterFor BTC 5m Up next", "RoundBook", "enterFor", enterArgs(BTC, FIVE, stake)),
);
const e = entered.logs.find((l) => l.eventName === "Entered")?.args as
  | { position: bigint; owner: Hex; agent: Hex; stake: bigint; payout: bigint; price: bigint }
  | undefined;
// The relay reads the mirror node's state, a few seconds behind consensus: wait for it to show the agent's trade.
const ownerAfter = await until(
  "the owner's USDC after the agent's entry",
  () => desk.usdcBalance(),
  (balance) => balance !== ownerBefore,
);
check(
  entered.status === "SUCCESS" &&
    e?.owner.toLowerCase() === desk.address.toLowerCase() &&
    e?.agent.toLowerCase() === agent.toLowerCase() &&
    ownerBefore - ownerAfter === stake,
  `the agent's own ContractExecute (${entered.transactionId}) opened position #${e?.position} for its owner ${desk.accountId}: ${dollars(stake)} from the owner's USDC (${dollars(ownerBefore)} → ${dollars(ownerAfter)}), the agent named on it`,
);
if (e)
  held.push({
    positionId: e.position,
    asset: "BTC",
    cadence: FIVE,
    startTs: B,
    lane: "next",
    up: true,
    stake: e.stake,
    payout: e.payout,
    price: e.price,
    entryHash: entered.hash,
  });
const overDay = await refusal("enterFor", enterArgs(BTC, FIVE, usd(0.4)));
check(overDay === "AgentOverPerDay", `0.40 more on a 0.60 day with 0.30 spent: refused (${overDay})`);

// 2. A live request, revoked at once by the owner alone: the escrowed request still fills.
await desk.untilFinal(["BTC"], B, (B + 120) * S);
const q = await desk.liveQuote("BTC", FIVE, B, false);
const maxPrice = BigInt(Math.round(Math.min(q.price + 0.02, MARKET.ceilingPrice) * 1e6)) * 10n ** 12n;
const liveArgs = [desk.address, BTC, BigInt(FIVE), BigInt(B), false, stake, maxPrice] as const;
// The request and the revoke go to the same node in turn, so the request is first in consensus order; the keeper's
// fill needs an observation 1–3 s after the request, so it lands after the revoke.
const submitted = await hapiSubmit(
  "agent",
  "requestEnterFor BTC 5m Down live",
  "RoundBook",
  "requestEnterFor",
  liveArgs,
);
const node = submitted.response.nodeId;
const revokeSent = await hapiSubmit("owner", "revoke the agent", "AgentPolicy", "revoke", [agent], node);
const [requested, revoked] = await Promise.all([hapiResult(submitted), hapiResult(revokeSent)]);
const r = requested.logs.find((l) => l.eventName === "EntryRequested")?.args as
  | { request: bigint }
  | undefined;
if (!r) throw new Error(`The agent's request did not land: ${requested.status} ${requested.error}`);
const stillActive = await until(
  "the revoke on the mirror",
  async () =>
    (await publicClient(NETWORK).readContract({
      address: policy,
      abi: agentPolicyAbi,
      functionName: "isActive",
      args: [desk.address, agent],
    })) as boolean,
  (active) => !active,
);
check(
  revoked.status === "SUCCESS" && !stillActive,
  `the owner's revoke (${revoked.transactionId}, ${revoked.status}) went to node ${node} right after the request and ended the agent's permission (isActive ${stillActive})`,
);
const status = await desk.untilSettled(r.request, (MARKET.requestTtlS + 30) * S);
const fill = status === "filled" ? await desk.fillOf(r.request) : null;
const order = (t: string) => Number(t);
check(
  fill !== null &&
    order(requested.consensus) < order(revoked.consensus) &&
    order(revoked.consensus) < order(fill.timestamp),
  `consensus order: request #${r.request} at ${requested.consensus}, the revoke at ${revoked.consensus}, the keeper's fill at ${fill?.timestamp ?? "—"} (${fill ? ledger.hashscan(fill.hash) : status}): the request escrowed before the revoke is honoured`,
);
if (fill)
  held.push({
    positionId: fill.position,
    asset: "BTC",
    cadence: FIVE,
    startTs: B,
    lane: "live",
    up: false,
    stake: fill.cost,
    payout: fill.payout,
    price: fill.price,
    entryHash: fill.hash,
    requestId: r.request,
  });

// 3. After the revoke: refused, shown once on chain.
const afterRevoke = await hapiResult(
  await hapiSubmit("agent", "requestEnterFor after the revoke", "RoundBook", "requestEnterFor", liveArgs),
);
check(
  afterRevoke.status !== "SUCCESS" && (await refusal("requestEnterFor", liveArgs)) === "AgentNotAllowed",
  `after the revoke the agent's call is refused on chain (${afterRevoke.transactionId}: ${afterRevoke.status}, AgentNotAllowed)`,
);

// 4. Limits that ran out yesterday: refused. Then revoked again, so the agent is left with nothing.
await setLimits(today - 1);
const expired = await refusal("requestEnterFor", liveArgs);
check(expired === "AgentExpired", `limits that expired yesterday: refused (${expired})`);
await desk.send(`revoke agent ${agentId}`, {
  address: policy,
  abi: agentPolicyAbi,
  functionName: "revoke",
  args: [agent],
});

// 5. The round settles and pays the owner.
const outcomes = await desk.untilResolved(held, (B + FIVE + 300) * S);
agentClient.close();
ownerClient.close();

const usdcAfter = await desk.usdcBalance();
const rounds = new Set<number>();
for (const h of held) rounds.add((await desk.position(h.positionId)).round);
const scope = scopeOf(held, rounds, [B, B + FIVE]);
scope.requests.add(r.request);
const events = await ledger.events(startedMs - 5 * S, Date.now(), scope, true);
writeRun("S01-10-agent", B, [
  `# S01 acceptance #10: an agent trading for its owner at ${utc(B * S)} UTC, ${new Date(B * S).toISOString().slice(0, 10)}`,
  "",
  `Market ${desk.version} on ${NETWORK}. Owner: the trader \`${desk.accountId}\`. Agent: \`${agentId}\` (long-zero \`${agent}\`), key 1 of {agent, owner}. Owner's USDC ${dollars(usdcBefore)} → ${dollars(usdcAfter)}.`,
  "",
  "## Checks",
  "",
  ...checks,
  "",
  "## Positions (the owner's)",
  "",
  ...ledger.positionTable(held, outcomes),
  "",
  "## Every transaction, in consensus order",
  "",
  ...(await ledger.eventTable(events)),
  "",
  "## Sent through Hedera's own API (ContractExecute)",
  "",
  "| Sender | Action | Status | Gas used | Fee (HBAR) | Consensus | Transaction |",
  "|---|---|---|---|---|---|---|",
  ...agentTxs.map(
    (t) =>
      `| ${t.sender} | ${t.label} | ${t.status}${t.error ? ` (${t.error.slice(0, 10)}…)` : ""} | ${t.gasUsed} | ${t.feeHbar.toFixed(4)} | ${t.consensus} | ${ledger.hashscan(t.hash)} |`,
  ),
  "",
  "## The owner's own transactions",
  "",
  ...ledger.sentTable(),
]);
console.log(
  `price check: live quote ${q.price.toFixed(4)}, filled at ${fill ? share(fill.price).toFixed(4) : "—"}`,
);
