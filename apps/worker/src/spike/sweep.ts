/**
 * S00 spike: the owner's exit. Moves an agent account's whole HBAR balance to the owner, signed and
 * paid by the owner key alone (the agent's key is 1 of {agent key, owner key}).
 *
 * Usage: tsx src/spike/sweep.ts <keys file written by agent-account.ts>
 */
import { readFileSync } from "node:fs";
import { Client, Hbar, PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";
import { NETWORK_CONFIG } from "@kakehiki/core";

const file = process.argv[2];
if (!file) throw new Error("usage: sweep.ts <keys file>");
const env = Object.fromEntries(
  readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => line.split("=", 2) as [string, string]),
);
const ownerKey = PrivateKey.fromStringECDSA(env.OWNER_KEY ?? "");
const owner = env.OWNER_ID ?? "";
const agent = env.AGENT_ID ?? "";

const res = await fetch(`${NETWORK_CONFIG.testnet.mirrorUrl}/api/v1/balances?account.id=${agent}`);
const tinybar = ((await res.json()) as { balances: { balance: number }[] }).balances[0]?.balance;
if (!tinybar) throw new Error(`no balance for ${agent}`);

const client = Client.forTestnet().setOperator(owner, ownerKey).setMaxAttempts(30);
const response = await new TransferTransaction()
  .addHbarTransfer(agent, Hbar.fromTinybars(-tinybar))
  .addHbarTransfer(owner, Hbar.fromTinybars(tinybar))
  .execute(client);
const record = await response.getRecord(client);
console.log(
  `owner sweeps ${Hbar.fromTinybars(tinybar).toString()} from ${agent} with the owner key alone: ` +
    `${record.receipt.status} · fee ${record.transactionFee.toString()} (paid by the owner) · ${response.transactionId.toString()}`,
);
client.close();
