/**
 * S00 spike: a testnet stand-in for Circle USDC, so the money paths (round entry, payouts, claim, refund,
 * Morpho supply, borrow, repay, liquidate) can be measured before test USDC arrives from Circle's faucet.
 * Same shape as testnet USDC 0.0.429274: fungible HTS token, 6 decimals, an admin and a freeze key,
 * `freezeDefault` false, no KYC key, no custom fees. Every number measured with it is re-checked with
 * real USDC once the faucet has paid out (context/10-build/spike.md, "Still to measure").
 *
 * Usage: tsx src/spike/stand-in-token.ts <recipient account id>
 * Creates the token with the operator as treasury and sends 100,000.000000 to the recipient, which must
 * accept it unassociated (an account auto-created from an EVM address has unlimited auto-associations).
 */
import {
  Client,
  PrivateKey,
  TokenCreateTransaction,
  TokenType,
  TransferTransaction,
} from "@hiero-ledger/sdk";

const DECIMALS = 6;
const UNIT = 10n ** BigInt(DECIMALS);
const INITIAL_SUPPLY = 1_000_000n * UNIT;
const GRANT = 100_000n * UNIT;
const MAX_ATTEMPTS = 30;

const recipient = process.argv[2];
if (!recipient) throw new Error("usage: stand-in-token.ts <recipient account id>");
const operatorId = process.env.HEDERA_TESTNET_OPERATOR_ID;
const operatorKeyText = process.env.HEDERA_TESTNET_OPERATOR_KEY;
if (!operatorId || !operatorKeyText) throw new Error("HEDERA_TESTNET_OPERATOR_ID/KEY are not set");
const operatorKey = PrivateKey.fromStringECDSA(operatorKeyText);
const client = Client.forTestnet().setOperator(operatorId, operatorKey).setMaxAttempts(MAX_ATTEMPTS);

const created = await new TokenCreateTransaction()
  .setTokenName("Kakehiki spike dollar")
  .setTokenSymbol("KSPD")
  .setTokenType(TokenType.FungibleCommon)
  .setDecimals(DECIMALS)
  .setInitialSupply(Number(INITIAL_SUPPLY))
  .setTreasuryAccountId(operatorId)
  .setAdminKey(operatorKey.publicKey)
  .setFreezeKey(operatorKey.publicKey)
  .setFreezeDefault(false)
  .execute(client);
const createRecord = await created.getRecord(client);
const tokenId = createRecord.receipt.tokenId;
if (!tokenId) throw new Error(`token create: ${createRecord.receipt.status.toString()}`);
console.log(
  `token ${tokenId.toString()} (${tokenId.toSolidityAddress()}): ${createRecord.receipt.status} · fee ${createRecord.transactionFee.toString()} · ${created.transactionId.toString()}`,
);

const sent = await new TransferTransaction()
  .addTokenTransfer(tokenId, operatorId, -Number(GRANT))
  .addTokenTransfer(tokenId, recipient, Number(GRANT))
  .execute(client);
const sendRecord = await sent.getRecord(client);
console.log(
  `send ${GRANT / UNIT} to ${recipient}: ${sendRecord.receipt.status} · fee ${sendRecord.transactionFee.toString()} · ${sent.transactionId.toString()}`,
);
client.close();
