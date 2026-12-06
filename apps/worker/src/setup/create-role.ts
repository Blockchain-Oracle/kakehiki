/**
 * Creates the Hedera account one of the worker's roles signs with, or a trader for the acceptance runs:
 * - house: the House agent (the keeper); its HCS topic logs its pricing decisions;
 * - archiver: its topic carries boundary proofs (D39);
 * - trader: a plain account like a wallet user's, no topic; `--usdc` moves test USDC to it from the operator
 *   (testnet only), so the scripted runs trade real Circle USDC through the vault;
 * - agents: pays to publish people's agents (each one's account, topics, profile) and tops up their HBAR float; no
 *   topic of its own (each agent has its own);
 * - funder: the testnet funder (D6) that makes and tops up visitors' test accounts from its HBAR and USDC; no topic.
 * Each gets its own ECDSA key with an EVM alias, so the same key signs its Hedera-native and EVM transactions, and
 * unlimited automatic token associations, so it can hold USDC without a separate step.
 *
 * The key is written to the secrets file before the account exists, so a run that stops halfway never strands
 * funded HBAR; the account id and topic follow as each step lands. The key is never printed.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm --filter @kakehiki/worker create-role --role house --network testnet --hbar 150
 *   pnpm --filter @kakehiki/worker create-role --role trader --network testnet --hbar 20 --usdc 5.5
 *
 * Writes KAKEHIKI_<ROLE>_<NETWORK>_KEY, _ACCOUNT and _TOPIC to ~/.secrets/kakehiki/roles-<network>.env (mode 600).
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  AccountCreateTransaction,
  AccountId,
  Client,
  Hbar,
  PrivateKey,
  TokenId,
  TransferTransaction,
} from "@hiero-ledger/sdk";
import { type EntityId, NETWORK_CONFIG, NETWORKS, usd } from "@kakehiki/core";
import { accountInfo, createTopic, sdkClient, untilMirrored } from "@kakehiki/hedera";
import type { Hex } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import { z } from "zod";

const MAX_ATTEMPTS = 30;
const TOPIC_MEMO = { house: "kakehiki house decisions", archiver: "kakehiki boundary proofs" } as const;

const { values } = parseArgs({
  options: {
    role: { type: "string" },
    network: { type: "string" },
    hbar: { type: "string" },
    usdc: { type: "string" },
  },
});
const role = z.enum(["house", "archiver", "trader", "agents", "funder"]).parse(values.role);
const network = z.enum(NETWORKS).parse(values.network);
const hbar = z.coerce.number().positive().max(1_000).parse(values.hbar);
const usdc = values.usdc === undefined ? null : z.coerce.number().positive().max(50).parse(values.usdc);
if (usdc !== null && (role !== "trader" || network !== "testnet")) {
  throw new Error("--usdc is for a testnet trader only");
}

const operatorId = process.env[`HEDERA_${network.toUpperCase()}_OPERATOR_ID`];
const operatorKey = process.env[`HEDERA_${network.toUpperCase()}_OPERATOR_KEY`];
if (!operatorId || !operatorKey)
  throw new Error(`HEDERA_${network.toUpperCase()}_OPERATOR_ID/KEY are not set`);

const prefix = `KAKEHIKI_${role.toUpperCase()}_${network.toUpperCase()}`;
const file = join(homedir(), ".secrets", "kakehiki", `roles-${network}.env`);
if (existsSync(file) && readFileSync(file, "utf8").includes(`${prefix}_`)) {
  throw new Error(`${file} already has ${prefix}_*: this role exists on ${network}`);
}
process.umask(0o077);
const save = (name: string, value: string) =>
  appendFileSync(file, `${prefix}_${name}=${value}\n`, { mode: 0o600 });

const key = PrivateKey.generateECDSA();
const privateKey = `0x${key.toStringRaw()}` as Hex;
const address = privateKeyToAddress(privateKey);
save("KEY", privateKey);

const funder = (network === "mainnet" ? Client.forMainnet() : Client.forTestnet())
  .setOperator(AccountId.fromString(operatorId), PrivateKey.fromStringECDSA(operatorKey))
  .setMaxAttempts(MAX_ATTEMPTS);
const created = await new AccountCreateTransaction()
  .setECDSAKeyWithAlias(key)
  .setInitialBalance(new Hbar(hbar))
  .setMaxAutomaticTokenAssociations(-1)
  .setAccountMemo(`kakehiki ${role}`)
  .execute(funder);
const receipt = await created.getReceipt(funder);
if (!receipt.accountId) throw new Error(`AccountCreate returned no account (${receipt.status.toString()})`);
const accountId = receipt.accountId.toString() as EntityId;
save("ACCOUNT", accountId);
console.log(
  `[${role}] account ${accountId} (${address}) with ${hbar} HBAR · ${created.transactionId.toString()}`,
);

const mirrored = await untilMirrored(`account ${accountId}`, () => accountInfo(network, accountId));
if (mirrored.evmAddress !== address.toLowerCase()) {
  throw new Error(`The mirror shows ${accountId} as ${mirrored.evmAddress}, not ${address}`);
}

if (usdc !== null) {
  // The account's unlimited automatic associations take the token on its first transfer.
  const token = TokenId.fromString(NETWORK_CONFIG[network].usdc);
  const amount = Number(usd(usdc));
  const sent = await new TransferTransaction()
    .addTokenTransfer(token, AccountId.fromString(operatorId), -amount)
    .addTokenTransfer(token, AccountId.fromString(accountId), amount)
    .execute(funder);
  const done = await sent.getReceipt(funder);
  console.log(
    `[${role}] ${usdc} USDC (${NETWORK_CONFIG[network].usdc}) from ${operatorId}: ${done.status.toString()} · ${sent.transactionId.toString()}`,
  );
}
funder.close();

if (role === "trader" || role === "agents" || role === "funder") {
  console.log(`[${role}] saved to ${file}`);
} else {
  const self = { network, accountId, privateKey };
  const client = sdkClient(self);
  const topicId = await createTopic(client, self, TOPIC_MEMO[role]);
  client.close();
  save("TOPIC", topicId);
  console.log(`[${role}] topic ${topicId} (${TOPIC_MEMO[role]}), writable by ${accountId} only`);
  console.log(`[${role}] saved to ${file}`);
}
