/**
 * Moves test HBAR between two of our own testnet roles (the House, the agents role, the operator), signed and paid by
 * the sender, with a memo saying why. Keys come from the environment only (load `~/.secrets/kakehiki/*.env` first).
 *
 * Usage: tsx src/spike/move-hbar.ts <from: house|agents|operator> <to account 0.0.x> <hbar> <memo>
 */
import { Client, Hbar, PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";

const [from, to, amount, memo] = process.argv.slice(2);
const ROLES: Record<string, [string | undefined, string | undefined]> = {
  house: [process.env.KAKEHIKI_HOUSE_TESTNET_ACCOUNT, process.env.KAKEHIKI_HOUSE_TESTNET_KEY],
  agents: [process.env.KAKEHIKI_AGENTS_TESTNET_ACCOUNT, process.env.KAKEHIKI_AGENTS_TESTNET_KEY],
  operator: [process.env.HEDERA_TESTNET_OPERATOR_ID, process.env.HEDERA_TESTNET_OPERATOR_KEY],
};
const role = ROLES[from ?? ""];
const hbar = Number(amount);
if (!role || !to || !(hbar > 0) || !memo)
  throw new Error("usage: move-hbar.ts <house|agents|operator> <0.0.x> <hbar> <memo>");
const [id, rawKey] = role;
if (!id || !rawKey) throw new Error(`${from}: account or key missing from the environment`);

const key = PrivateKey.fromStringECDSA(rawKey.replace(/^0x/, ""));
const client = Client.forTestnet().setOperator(id, key).setMaxAttempts(30);
const response = await new TransferTransaction()
  .addHbarTransfer(id, new Hbar(-hbar))
  .addHbarTransfer(to, new Hbar(hbar))
  .setTransactionMemo(memo.slice(0, 100))
  .execute(client);
const record = await response.getRecord(client);
console.log(
  `${from} ${id} → ${to}: ${hbar} HBAR · ${record.receipt.status} · fee ${record.transactionFee.toString()} · ${response.transactionId.toString()}`,
);
client.close();
