/**
 * Opens (or adds to) the House's borrow position with native Hedera transactions, the way a test account or HashPack
 * signs on the Borrow page: WHBAR association if needed, wrap through the WhbarHelper, an HTS allowance to Morpho,
 * `supplyCollateral`, then `borrow` with the House's EVM alias as owner and receiver. Proves Morpho sees the alias as
 * msg.sender on a native call (its `borrow` refuses anyone but the owner), and gives the House a position to guard.
 * Keys from the environment only. Usage: tsx src/spike/borrow-native.ts <hbar to post> <usd to borrow>
 */

import {
  AccountAllowanceApproveTransaction,
  AccountId,
  Client,
  ContractExecuteTransaction,
  ContractId,
  Hbar,
  PrivateKey,
  TokenAssociateTransaction,
  TokenId,
  type TransactionResponse,
} from "@hiero-ledger/sdk";
import { BORROW, type EntityId, entityIdToEvmAddress, morphoAbi, NETWORK_CONFIG } from "@kakehiki/core";
import { readBorrowPosition, tokenRelationship } from "@kakehiki/hedera";
import { encodeFunctionData, type Hex, hexToBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const hbar = Number(process.argv[2]);
const usd = Number(process.argv[3] ?? "0");
const id = process.env.KAKEHIKI_HOUSE_TESTNET_ACCOUNT as EntityId | undefined;
const rawKey = process.env.KAKEHIKI_HOUSE_TESTNET_KEY;
const market = BORROW.testnet;
if (!(hbar >= 0) || !id || !rawKey || !market)
  throw new Error("usage: borrow-native.ts <hbar> <usd> (House env set)");
const config = NETWORK_CONFIG.testnet;
const key = PrivateKey.fromStringECDSA(rawKey.replace(/^0x/, ""));
const alias = privateKeyToAccount((rawKey.startsWith("0x") ? rawKey : `0x${rawKey}`) as Hex).address;
const client = Client.forTestnet().setOperator(id, key).setMaxAttempts(30);
const params = {
  loanToken: entityIdToEvmAddress(config.usdc) as Hex,
  collateralToken: entityIdToEvmAddress(config.whbar) as Hex,
  oracle: market.oracle.address,
  irm: market.irm,
  lltv: BigInt(market.lltv),
} as const;
const tinybars = BigInt(Math.round(hbar * 1e8));

async function done(what: string, response: TransactionResponse) {
  const receipt = await response.getReceipt(client);
  console.log(`${what}: ${receipt.status} · ${response.transactionId.toString()}`);
}

const execute = (contract: string, gas: number, data: Hex, payable = 0n) => {
  const tx = new ContractExecuteTransaction()
    .setContractId(ContractId.fromString(contract))
    .setGas(gas)
    .setFunctionParameters(hexToBytes(data));
  return (payable > 0n ? tx.setPayableAmount(Hbar.fromTinybars(payable.toString())) : tx).execute(client);
};

console.log(`House ${id} alias ${alias}`);
if (hbar > 0) {
  if (!(await tokenRelationship("testnet", id, config.whbar).catch(() => null))) {
    await done(
      "associate WHBAR",
      await new TokenAssociateTransaction()
        .setAccountId(AccountId.fromString(id))
        .setTokenIds([TokenId.fromString(config.whbar)])
        .execute(client),
    );
  }
  const deposit = encodeFunctionData({
    abi: [{ type: "function", name: "deposit", stateMutability: "payable", inputs: [], outputs: [] }],
    functionName: "deposit",
  });
  await done("wrap", await execute(config.saucerswap.whbarHelper, 90_000, deposit, tinybars));
  await done(
    "WHBAR limit to Morpho",
    await new AccountAllowanceApproveTransaction()
      .approveTokenAllowance(
        TokenId.fromString(config.whbar),
        AccountId.fromString(id),
        ContractId.fromString(market.Morpho.id),
        Number(tinybars),
      )
      .execute(client),
  );
  const supply = encodeFunctionData({
    abi: morphoAbi,
    functionName: "supplyCollateral",
    args: [params, tinybars, alias, "0x"],
  });
  await done("supplyCollateral", await execute(market.Morpho.id, 900_000, supply));
}
if (usd > 0) {
  const borrow = encodeFunctionData({
    abi: morphoAbi,
    functionName: "borrow",
    args: [params, BigInt(Math.round(usd * 1e6)), 0n, alias, alias],
  });
  await done("borrow", await execute(market.Morpho.id, 950_000, borrow));
}
const position = await readBorrowPosition("testnet", alias);
console.log(
  "position",
  JSON.stringify(position, (_, v) => (typeof v === "bigint" ? v.toString() : v)),
);
client.close();
process.exit(0);
