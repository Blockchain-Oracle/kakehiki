/**
 * Sends test HBAR between our own testnet accounts: from the operator (the faucet's account), the trader or the
 * archiver, to a role account (the trader or an agent pays its own gas; the House pays for prices, fills and payouts,
 * and holds new trades when its float falls under `HOUSE_RULES.float.criticalHbar`). Testnet only: mainnet money is
 * Abu's to move.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; . ~/.secrets/kakehiki/roles-testnet.env; set +a
 *   pnpm --filter @kakehiki/worker top-up --account 0.0.x --hbar 30 [--from operator|trader|agent|archiver|house]
 */
import { parseArgs } from "node:util";
import { AccountId, Hbar, TransferTransaction } from "@hiero-ledger/sdk";
import { type EntityId, NETWORK_CONFIG } from "@kakehiki/core";
import { accountInfo, sdkClient } from "@kakehiki/hedera";

const MAX_HBAR = 50;
const SOURCES = {
  operator: { id: "HEDERA_TESTNET_OPERATOR_ID", key: "HEDERA_TESTNET_OPERATOR_KEY" },
  trader: { id: "KAKEHIKI_TRADER_TESTNET_ACCOUNT", key: "KAKEHIKI_TRADER_TESTNET_KEY" },
  /** The acceptance runs' agent account: idle since S01, so its spare HBAR can keep a live role going. */
  agent: { id: "KAKEHIKI_AGENT_TESTNET_ACCOUNT", key: "KAKEHIKI_AGENT_TESTNET_KEY" },
  /** Native transfers only: they leave the archiver's EVM nonce (its fills and expiries) untouched. */
  archiver: { id: "KAKEHIKI_ARCHIVER_TESTNET_ACCOUNT", key: "KAKEHIKI_ARCHIVER_TESTNET_KEY" },
  /** Native too, so the keeper's queued EVM transactions on the House's key never race it. */
  house: { id: "KAKEHIKI_HOUSE_TESTNET_ACCOUNT", key: "KAKEHIKI_HOUSE_TESTNET_KEY" },
} as const;

const { values } = parseArgs({
  options: {
    account: { type: "string" },
    hbar: { type: "string" },
    from: { type: "string", default: "operator" },
  },
});
const account = values.account as EntityId | undefined;
const hbar = Number(values.hbar);
const source = SOURCES[values.from as keyof typeof SOURCES];
if (!account || !/^0\.0\.\d+$/.test(account)) throw new Error("--account 0.0.x is required");
if (!(hbar > 0 && hbar <= MAX_HBAR)) throw new Error(`--hbar must be between 0 and ${MAX_HBAR}`);
if (!source) throw new Error(`--from must be one of ${Object.keys(SOURCES).join(", ")}`);
const fromId = process.env[source.id];
const fromKey = process.env[source.key];
if (!fromId || !fromKey) throw new Error(`${source.id}/${source.key} are not set`);
if (fromId === account) throw new Error("--account is the sender");

const client = sdkClient({
  network: "testnet",
  accountId: fromId as EntityId,
  privateKey: (fromKey.startsWith("0x") ? fromKey : `0x${fromKey}`) as `0x${string}`,
});
const before = await accountInfo("testnet", account);
const sent = await new TransferTransaction()
  .addHbarTransfer(AccountId.fromString(fromId), new Hbar(-hbar))
  .addHbarTransfer(AccountId.fromString(account), new Hbar(hbar))
  .execute(client);
const receipt = await sent.getReceipt(client);
client.close();
console.log(
  `${hbar} test HBAR ${fromId} → ${account} (had ${((before?.tinybars ?? 0) / 1e8).toFixed(2)}): ` +
    `${receipt.status.toString()} · ${NETWORK_CONFIG.testnet.hashscanUrl}/transaction/${sent.transactionId.toString()}`,
);
