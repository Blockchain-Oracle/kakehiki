/**
 * S00 spike helpers for the payout measurements (context/10-build/spike.md): the two ways a USDC payout
 * can fail on Hedera, set up with the stand-in dollar token from stand-in-token.ts.
 *
 * Usage: tsx src/spike/token-admin.ts closed-account
 *          creates an account with no automatic associations (it cannot receive any token it hasn't
 *          associated) and prints its id and EVM address; its key is never printed or kept.
 *        tsx src/spike/token-admin.ts freeze|unfreeze <token id> <account id>
 *          freezes or unfreezes the account for the token, signed with the token's freeze key (the operator).
 */
import {
  AccountCreateTransaction,
  Client,
  Hbar,
  PrivateKey,
  TokenFreezeTransaction,
  TokenUnfreezeTransaction,
} from "@hiero-ledger/sdk";

const MAX_ATTEMPTS = 30;
const CLOSED_ACCOUNT_HBAR = 2;

const operatorId = process.env.HEDERA_TESTNET_OPERATOR_ID;
const operatorKeyText = process.env.HEDERA_TESTNET_OPERATOR_KEY;
if (!operatorId || !operatorKeyText) throw new Error("HEDERA_TESTNET_OPERATOR_ID/KEY are not set");
const client = Client.forTestnet()
  .setOperator(operatorId, PrivateKey.fromStringECDSA(operatorKeyText))
  .setMaxAttempts(MAX_ATTEMPTS);

const [command, tokenId, accountId] = process.argv.slice(2);

if (command === "closed-account") {
  const key = PrivateKey.generateECDSA();
  const response = await new AccountCreateTransaction()
    .setECDSAKeyWithAlias(key)
    .setMaxAutomaticTokenAssociations(0)
    .setInitialBalance(new Hbar(CLOSED_ACCOUNT_HBAR))
    .execute(client);
  const receipt = await response.getReceipt(client);
  console.log(
    `closed account ${receipt.accountId?.toString()} (0x${key.publicKey.toEvmAddress()}): ${receipt.status}`,
  );
} else if ((command === "freeze" || command === "unfreeze") && tokenId && accountId) {
  const tx =
    command === "freeze"
      ? new TokenFreezeTransaction().setTokenId(tokenId).setAccountId(accountId)
      : new TokenUnfreezeTransaction().setTokenId(tokenId).setAccountId(accountId);
  const response = await tx.execute(client);
  const receipt = await response.getReceipt(client);
  console.log(`${command} ${accountId} for ${tokenId}: ${receipt.status}`);
} else {
  throw new Error("usage: token-admin.ts closed-account | freeze|unfreeze <token id> <account id>");
}
client.close();
