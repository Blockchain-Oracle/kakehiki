/**
 * S06 acceptance on testnet: a treasury's mechanics with three role accounts as owners (trader, operator, archiver,
 * 2 of 3). `mechanics`: the trader creates the treasury (threshold key, unlimited automatic associations) and proposes
 * an HBAR transfer from it as a schedule whose admin key is 1 of [the proposer, the app's cancel key]; the operator
 * then signs it from its EVM address by HIP-755 (`signSchedule()` sent to the schedule's own address), and the
 * network runs it. `sign <scheduleId> <role>`: a role signs a waiting schedule with `ScheduleSign`.
 *
 * Writes context/acceptance/runs/S06-treasury-<step>-<UTC>.md. Load hedera-testnet.env and roles-testnet.env first.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  KeyList,
  PrivateKey,
  PublicKey,
  ScheduleCreateTransaction,
  ScheduleSignTransaction,
  Timestamp,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { type EntityId, entityIdToEvmAddress, NETWORK_CONFIG, TREASURY_CANCEL_KEY } from "@kakehiki/core";
import { decodeMove, readSchedule, scheduledResult, treasuryKey } from "@kakehiki/hedera";
import { createPublicClient, createWalletClient, encodeFunctionData, type Hex, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const NET = "testnet" as const;
const config = NETWORK_CONFIG[NET];
const lines: string[] = [];
const log = (line: string) => {
  console.log(line);
  lines.push(line);
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function role(prefix: string, idVar: string, keyVar: string) {
  const id = process.env[idVar];
  const key = process.env[keyVar];
  if (!id || !key) throw new Error(`${prefix}: ${idVar}/${keyVar} not set`);
  const privateKey = PrivateKey.fromStringECDSA(key.replace(/^0x/, ""));
  return { name: prefix, id: id as EntityId, key: privateKey, raw: key.replace(/^0x/, "") };
}
const trader = role("trader", "KAKEHIKI_TRADER_TESTNET_ACCOUNT", "KAKEHIKI_TRADER_TESTNET_KEY");
const operator = role("operator", "HEDERA_TESTNET_OPERATOR_ID", "HEDERA_TESTNET_OPERATOR_KEY");
const archiver = role("archiver", "KAKEHIKI_ARCHIVER_TESTNET_ACCOUNT", "KAKEHIKI_ARCHIVER_TESTNET_KEY");
const ROLES = { trader, operator, archiver };

const clientFor = (r: typeof trader) => Client.forTestnet().setOperator(r.id, r.key).setMaxAttempts(30);
const hashscan = (path: string) => `${config.hashscanUrl}/${path}`;
const SIGN_SCHEDULE_ABI = parseAbi(["function signSchedule() returns (int64)"]);

async function until<T>(what: string, read: () => Promise<T | null>, ok: (v: T) => boolean, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const v = await read().catch(() => null);
    if (v !== null && ok(v)) return v;
    await wait(3_000);
  }
  throw new Error(`timed out waiting for ${what}`);
}

function report(step: string) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
  mkdirSync("../../context/acceptance/runs", { recursive: true });
  const path = `../../context/acceptance/runs/S06-treasury-${step}-${stamp}.md`;
  writeFileSync(
    path,
    `# S06 treasury · ${step} · ${new Date().toISOString()}\n\n${lines.map((l) => `- ${l}`).join("\n")}\n`,
  );
  console.log(`report: ${path}`);
}

async function mechanics() {
  const client = clientFor(trader);
  const owners = [trader, operator, archiver];
  // 1. The treasury: 2 of the owners' keys, no alias, every token arriving associates itself.
  const created = await new AccountCreateTransaction()
    .setKeyWithoutAlias(
      new KeyList(
        owners.map((o) => o.key.publicKey),
        2,
      ),
    )
    .setInitialBalance(new Hbar(0.5))
    .setMaxAutomaticTokenAssociations(-1)
    .setAccountMemo("Kakehiki treasury")
    .execute(client);
  const createdRecord = await created.getRecord(client);
  const treasury = createdRecord.receipt.accountId?.toString() as EntityId;
  log(
    `treasury ${treasury} created by the trader: ${createdRecord.receipt.status} · fee ${createdRecord.transactionFee.toString()} · ${hashscan(`transaction/${created.transactionId.toString()}`)}`,
  );
  const key = await until(
    "the treasury key on the mirror",
    () => treasuryKey(NET, treasury),
    () => true,
  );
  log(
    `mirror key: ${key.threshold} of ${key.keys.length} (${key.keys.map((k) => k.slice(0, 8)).join(", ")}) · automatic associations ${key.autoAssociations}`,
  );

  // 2. A transfer proposed by the trader: its signature on the create is one of the two.
  const inner = new TransferTransaction()
    .addHbarTransfer(AccountId.fromString(treasury), Hbar.fromTinybars(-10_000_000))
    .addHbarTransfer(AccountId.fromString(operator.id), Hbar.fromTinybars(10_000_000));
  const admin = new KeyList([trader.key.publicKey, PublicKey.fromStringECDSA(TREASURY_CANCEL_KEY[NET])], 1);
  const expiry = Math.floor(Date.now() / 1000) + 3_600;
  const schedule = await new ScheduleCreateTransaction()
    .setScheduledTransaction(inner)
    .setPayerAccountId(AccountId.fromString(treasury))
    .setAdminKey(admin)
    .setExpirationTime(new Timestamp(expiry, 0))
    .setWaitForExpiry(false)
    .setScheduleMemo("Kakehiki treasury · send 0.1 HBAR")
    .execute(client);
  const scheduleRecord = await schedule.getRecord(client);
  const scheduleId = scheduleRecord.receipt.scheduleId?.toString() as EntityId;
  const createTx = schedule.transactionId.toString();
  log(
    `schedule ${scheduleId} proposed by the trader: ${scheduleRecord.receipt.status} · fee ${scheduleRecord.transactionFee.toString()} · ${hashscan(`transaction/${createTx}`)}`,
  );
  const view = await until(
    "the schedule on the mirror",
    () => readSchedule(NET, scheduleId),
    () => true,
  );
  const move = decodeMove(NET, treasury, view.body);
  log(
    `decoded from its body: ${JSON.stringify(move)} · payer ${view.payer} · signers ${view.signers.length}`,
  );
  log(
    `expires ${new Date(view.expiresAtS * 1000).toISOString()} · executed ${view.executedAtS ?? "not yet"}`,
  );

  // 3. HIP-755: the operator signs from its EVM address, by calling signSchedule() on the schedule's own address.
  await hip755(scheduleId, "operator");
  const after = await until(
    "the schedule to run or a second signature",
    () => readSchedule(NET, scheduleId),
    (v) => v.executedAtS !== null || v.signers.length + v.evmSigners.length >= 2,
    30,
  ).catch(() => null);
  if (!after) {
    log("after HIP-755: no second signature on the schedule after 90 s");
    report("mechanics");
    client.close();
    return;
  }
  log(
    `after HIP-755: native signers ${after.signers.length} · EVM signers ${after.evmSigners.map((e) => e.accountId).join(", ") || "none"} · executed ${after.executedAtS ?? "not yet"}`,
  );
  const ran = await until(
    "the scheduled transfer's record",
    () => scheduledResult(NET, createTx),
    () => true,
  ).catch(() => null);
  log(
    ran
      ? `the transfer ran: ${ran.result} at ${ran.consensusTs} · ${hashscan(`transaction/${ran.consensusTs}`)}`
      : "no scheduled record yet",
  );
  report("mechanics");
  client.close();
}

/** HIP-755: an ECDSA account signs a schedule by sending `signSchedule()` to the schedule's own address. */
async function hip755(scheduleId: EntityId, who: keyof typeof ROLES) {
  const r = ROLES[who];
  const chain = {
    id: config.chainId,
    name: "hedera-testnet",
    nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
    rpcUrls: { default: { http: [config.relayUrl] } },
  } as const;
  const account = privateKeyToAccount(`0x${r.raw}` as Hex);
  const publicClient = createPublicClient({ chain, transport: http(config.relayUrl) });
  const wallet = createWalletClient({ account, chain, transport: http(config.relayUrl) });
  const request = {
    account,
    to: entityIdToEvmAddress(scheduleId),
    data: encodeFunctionData({ abi: SIGN_SCHEDULE_ABI, functionName: "signSchedule" }),
  };
  try {
    const gas = await publicClient.estimateGas(request);
    log(`HIP-755 gas estimate for signSchedule(): ${gas}`);
    const hash = await wallet.sendTransaction({ ...request, gas: (gas * 13n) / 10n });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    log(
      `HIP-755 signSchedule() from the ${who}'s EVM address ${account.address}: ${receipt.status} · gas used ${receipt.gasUsed} · ${hashscan(`transaction/${hash}`)}`,
    );
  } catch (error) {
    log(`HIP-755 signSchedule() failed: ${String(error).split("\n")[0]?.slice(0, 300)}`);
  }
}

async function sign(scheduleId: string, who: keyof typeof ROLES) {
  const r = ROLES[who];
  const client = clientFor(r);
  const response = await new ScheduleSignTransaction().setScheduleId(scheduleId).execute(client);
  const record = await response.getRecord(client);
  log(
    `${who} signed ${scheduleId}: ${record.receipt.status} · fee ${record.transactionFee.toString()} · ${hashscan(`transaction/${response.transactionId.toString()}`)}`,
  );
  report(`sign-${who}`);
  client.close();
}

const [step, a, b] = process.argv.slice(2);
if (step === "mechanics") await mechanics();
else if (step === "sign" && a && b && b in ROLES) await sign(a, b as keyof typeof ROLES);
else if (step === "hip755" && a && b && b in ROLES) {
  await hip755(a as EntityId, b as keyof typeof ROLES);
  const after = await until(
    "a new signature",
    () => readSchedule(NET, a as EntityId),
    () => true,
  );
  log(
    `schedule ${a}: native signers ${after.signers.map((k) => k.key.slice(0, 8)).join(", ")} · EVM signers ${after.evmSigners.map((e) => e.accountId).join(", ") || "none"} · executed ${after.executedAtS ?? "not yet"}`,
  );
  report(`hip755-${b}`);
} else
  throw new Error("usage: treasury-run.ts mechanics | sign|hip755 <scheduleId> <trader|operator|archiver>");
