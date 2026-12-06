/**
 * Sends test HBAR (and test USDC, `--usdc`) between our own testnet accounts: from the operator (the faucet's account), the trader or the
 * archiver, to a role account (the trader or an agent pays its own gas; the House pays for prices, fills and payouts,
 * and holds new trades when its float falls under `HOUSE_RULES.float.criticalHbar`). Testnet only: mainnet money is
 * Abu's to move.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; . ~/.secrets/kakehiki/roles-testnet.env; set +a
 *   pnpm --filter @kakehiki/worker top-up --account 0.0.x --hbar 30 [--usdc 18] [--from operator|trader|agent|archiver|house]
 *
 * Faucet money often lands on one of ours rather than where it's needed (the signed-in Hedera faucet pays the portal's
 * own account, the operator), and this moves it on: to the test-account funder, say.
 */
import { parseArgs } from "node:util";
import { AccountId, Hbar, TokenId, TransferTransaction } from "@hiero-ledger/sdk";
import { type EntityId, NETWORK_CONFIG } from "@kakehiki/core";
import { accountInfo, sdkClient } from "@kakehiki/hedera";

const MAX_HBAR = 50;
const MAX_USDC = 50;
const USDC_UNITS = 1_000_000;
const SOURCES = {
  operator: { id: "HEDERA_TESTNET_OPERATOR_ID", key: "HEDERA_TESTNET_OPERATOR_KEY" },
  trader: { id: "KAKEHIKI_TRADER_TESTNET_ACCOUNT", key: "KAKEHIKI_TRADER_TESTNET_KEY" },
  /** The acceptance runs' agent account: idle since S01, so its spare HBAR can keep a live role going. */
  agent: { id: "KAKEHIKI_AGENT_TESTNET_ACCOUNT", key: "KAKEHIKI_AGENT_TESTNET_KEY" },
  /** Native transfers only: they leave the archiver's EVM nonce (its fills and expiries) untouched. */
  archiver: { id: "KAKEHIKI_ARCHIVER_TESTNET_ACCOUNT", key: "KAKEHIKI_ARCHIVER_TESTNET_KEY" },
  /** Native too, so the keeper's queued EVM transactions on the House's key never race it. */
  house: { id: "KAKEHIKI_HOUSE_TESTNET_ACCOUNT", key: "KAKEHIKI_HOUSE_TESTNET_KEY" },
  /** Kakehiki's agents account (treasury floats): native transfers only, like the House. */
  agents: { id: "KAKEHIKI_AGENTS_TESTNET_ACCOUNT", key: "KAKEHIKI_AGENTS_TESTNET_KEY" },
} as const;

const { values } = parseArgs({
  options: {
    account: { type: "string" },
    hbar: { type: "string", default: "0" },
    usdc: { type: "string", default: "0" },
    from: { type: "string", default: "operator" },
  },
});
const account = values.account as EntityId | undefined;
const hbar = Number(values.hbar);
const usdc = Number(values.usdc);
const source = SOURCES[values.from as keyof typeof SOURCES];
if (!account || !/^0\.0\.\d+$/.test(account)) throw new Error("--account 0.0.x is required");
if (!(hbar >= 0 && hbar <= MAX_HBAR)) throw new Error(`--hbar must be between 0 and ${MAX_HBAR}`);
if (!(usdc >= 0 && usdc <= MAX_USDC)) throw new Error(`--usdc must be between 0 and ${MAX_USDC}`);
if (hbar === 0 && usdc === 0) throw new Error("send something: --hbar, --usdc or both");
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
const transfer = new TransferTransaction();
if (hbar > 0) {
  transfer
    .addHbarTransfer(AccountId.fromString(fromId), new Hbar(-hbar))
    .addHbarTransfer(AccountId.fromString(account), new Hbar(hbar));
}
if (usdc > 0) {
  // Whole cents only; the receiver needs an association or a free automatic slot (the funder has unlimited ones).
  const units = Math.round(usdc * 100) * (USDC_UNITS / 100);
  const token = TokenId.fromString(NETWORK_CONFIG.testnet.usdc);
  transfer
    .addTokenTransfer(token, AccountId.fromString(fromId), -units)
    .addTokenTransfer(token, AccountId.fromString(account), units);
}
const sent = await transfer.execute(client);
const receipt = await sent.getReceipt(client);
client.close();
console.log(
  `${hbar} test HBAR, ${usdc} test USDC ${fromId} → ${account} (had ${((before?.tinybars ?? 0) / 1e8).toFixed(2)} HBAR): ` +
    `${receipt.status.toString()} · ${NETWORK_CONFIG.testnet.hashscanUrl}/transaction/${sent.transactionId.toString()}`,
);
