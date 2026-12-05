/**
 * Sends test HBAR from the testnet operator to one of our own testnet role accounts (the trader or an agent pays its
 * own gas; the acceptance runs use more than the first grant). Testnet only: mainnet money is Abu's to move.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm --filter @kakehiki/worker top-up --account 0.0.x --hbar 30
 */
import { parseArgs } from "node:util";
import { AccountId, Hbar, TransferTransaction } from "@hiero-ledger/sdk";
import { type EntityId, NETWORK_CONFIG } from "@kakehiki/core";
import { accountInfo, sdkClient } from "@kakehiki/hedera";

const MAX_HBAR = 50;
const { values } = parseArgs({ options: { account: { type: "string" }, hbar: { type: "string" } } });
const account = values.account as EntityId | undefined;
const hbar = Number(values.hbar);
if (!account || !/^0\.0\.\d+$/.test(account)) throw new Error("--account 0.0.x is required");
if (!(hbar > 0 && hbar <= MAX_HBAR)) throw new Error(`--hbar must be between 0 and ${MAX_HBAR}`);
const operatorId = process.env.HEDERA_TESTNET_OPERATOR_ID;
const operatorKey = process.env.HEDERA_TESTNET_OPERATOR_KEY;
if (!operatorId || !operatorKey) throw new Error("HEDERA_TESTNET_OPERATOR_ID/KEY are not set");

const client = sdkClient({
  network: "testnet",
  accountId: operatorId as EntityId,
  privateKey: (operatorKey.startsWith("0x") ? operatorKey : `0x${operatorKey}`) as `0x${string}`,
});
const before = await accountInfo("testnet", account);
const sent = await new TransferTransaction()
  .addHbarTransfer(AccountId.fromString(operatorId), new Hbar(-hbar))
  .addHbarTransfer(AccountId.fromString(account), new Hbar(hbar))
  .execute(client);
const receipt = await sent.getReceipt(client);
client.close();
console.log(
  `${hbar} test HBAR ${operatorId} → ${account} (had ${((before?.tinybars ?? 0) / 1e8).toFixed(2)}): ` +
    `${receipt.status.toString()} · ${NETWORK_CONFIG.testnet.hashscanUrl}/transaction/${sent.transactionId.toString()}`,
);
