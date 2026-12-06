/**
 * Turns test HBAR we already hold back into spendable HBAR, testnet only, without touching any EVM nonce (every
 * transaction here is a native Hedera one, so the keeper's queued EVM transactions on the same key never race it):
 *
 * - `--unwrap operator|house`: that account's WHBAR back to HBAR through SaucerSwap's WHBAR helper (an HTS allowance
 *   to the helper, then `unwrapWhbar`, ≈ 808,000 gas).
 * - `--pool <percent> --serial <n>`: the House takes that share of its WHBAR/USDC position's liquidity out (decrease,
 *   then collect straight to the House: the testnet position manager isn't associated with Circle's USDC, so it
 *   can't hold it on the way), then unwraps the WHBAR it got. The pool keeps the rest.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; . ~/.secrets/kakehiki/roles-testnet.env; set +a
 *   pnpm exec tsx src/setup/free-hbar.ts --unwrap operator
 *   pnpm exec tsx src/setup/free-hbar.ts --pool 60 --serial 522
 */
import { parseArgs } from "node:util";
import {
  AccountAllowanceApproveTransaction,
  ContractExecuteTransaction,
  ContractId,
  TokenAssociateTransaction,
  TokenId,
} from "@hiero-ledger/sdk";
import { type EntityId, NETWORK_CONFIG } from "@kakehiki/core";
import {
  amountsForLiquidity,
  readWhbarUsdcPool,
  saucerPositionManagerAbi,
  sdkClient,
  whbarUsdcPoolKey,
} from "@kakehiki/hedera";
import { encodeFunctionData, type Hex, hexToBytes, maxUint128, parseAbi } from "viem";
import { readPosition } from "../house/saucer";

const network = "testnet";
const config = NETWORK_CONFIG[network];
const SLIPPAGE_PERCENT = 3n;
/** Measured on testnet: `unwrapWhbar` used 808,166; a decrease and collect
 * used 752,024 before its WHBAR transfer ran dry on an automatic association. */
const UNWRAP_GAS = 850_000;
const DECREASE_GAS = 1_000_000;
const helperAbi = parseAbi(["function unwrapWhbar(uint256 wad)"]);

const { values } = parseArgs({
  options: {
    unwrap: { type: "string" },
    pool: { type: "string" },
    serial: { type: "string" },
  },
});

function signer(idVar: string, keyVar: string) {
  const id = process.env[idVar] as EntityId | undefined;
  const key = process.env[keyVar];
  if (!id || !key) throw new Error(`${idVar}/${keyVar} are not set`);
  return { accountId: id, privateKey: (key.startsWith("0x") ? key : `0x${key}`) as Hex };
}

const mirror = <T>(path: string): Promise<T> =>
  fetch(`${config.mirrorUrl}/api/v1${path}`).then((r) => r.json() as Promise<T>);

async function hbarOf(account: EntityId): Promise<number> {
  const r = await mirror<{ balances: { balance: number }[] }>(`/balances?account.id=${account}`);
  return (r.balances[0]?.balance ?? 0) / 1e8;
}

const ACCOUNTS = {
  operator: ["HEDERA_TESTNET_OPERATOR_ID", "HEDERA_TESTNET_OPERATOR_KEY"],
  house: ["KAKEHIKI_HOUSE_TESTNET_ACCOUNT", "KAKEHIKI_HOUSE_TESTNET_KEY"],
} as const;

async function unwrapAll(who: keyof typeof ACCOUNTS): Promise<void> {
  const [idVar, keyVar] = ACCOUNTS[who];
  const account = signer(idVar, keyVar);
  const client = sdkClient({ network, ...account });
  const whbar = config.whbar;
  const held = await mirror<{ tokens: { balance: number }[] }>(
    `/accounts/${account.accountId}/tokens?token.id=${whbar}`,
  );
  const amount = held.tokens[0]?.balance ?? 0;
  if (amount === 0) {
    console.log(`${who} holds no WHBAR`);
    client.close();
    return;
  }
  const helper = config.saucerswap.whbarHelper;
  const before = await hbarOf(account.accountId);
  const approve = await new AccountAllowanceApproveTransaction()
    .approveTokenAllowance(TokenId.fromString(whbar), account.accountId, helper, amount)
    .execute(client);
  console.log("allowance:", (await approve.getReceipt(client)).status.toString());
  const unwrap = await new ContractExecuteTransaction()
    .setContractId(ContractId.fromString(helper))
    .setGas(UNWRAP_GAS)
    .setFunctionParameters(
      hexToBytes(encodeFunctionData({ abi: helperAbi, functionName: "unwrapWhbar", args: [BigInt(amount)] })),
    )
    .execute(client);
  const receipt = await unwrap.getReceipt(client);
  await new Promise((r) => setTimeout(r, 5_000));
  console.log(
    `unwrap ${amount / 1e8} WHBAR (${who}): ${receipt.status.toString()} · ${before.toFixed(2)} → ${(await hbarOf(account.accountId)).toFixed(2)} HBAR · ${config.hashscanUrl}/transaction/${unwrap.transactionId.toString()}`,
  );
  client.close();
  if (receipt.status.toString() === "SUCCESS") await unwrapAll("house");
}

if (values.unwrap) {
  if (!(values.unwrap in ACCOUNTS)) throw new Error("--unwrap takes operator or house");
  await unwrapAll(values.unwrap as keyof typeof ACCOUNTS);
}

if (values.pool) {
  const percent = BigInt(values.pool);
  if (!(percent > 0n && percent <= 90n)) throw new Error("--pool takes 1–90 (percent of the position)");
  if (!values.serial) throw new Error("--serial is required");
  const house = signer("KAKEHIKI_HOUSE_TESTNET_ACCOUNT", "KAKEHIKI_HOUSE_TESTNET_KEY");
  const houseEvm = (await mirror<{ evm_address: Hex }>(`/accounts/${house.accountId}?transactions=false`))
    .evm_address;
  const position = await readPosition(network, BigInt(values.serial));
  const pool = await readWhbarUsdcPool(network);
  if (!pool) throw new Error("The WHBAR/USDC pool isn't there");
  const key = whbarUsdcPoolKey(network);
  const liquidity = (position.liquidity * percent) / 100n;
  const out = amountsForLiquidity(pool.sqrtPriceX96, position.tickLower, position.tickUpper, liquidity);
  const whbarOut = key.whbarIsToken0 ? out.amount0 : out.amount1;
  const usdcOut = key.whbarIsToken0 ? out.amount1 : out.amount0;
  console.log(
    `position ${values.serial}: taking ${percent}% of its liquidity ≈ ${(Number(whbarOut) / 1e8).toFixed(2)} HBAR + ${(Number(usdcOut) / 1e6).toFixed(2)} USDC`,
  );
  const less = (n: bigint) => (n * (100n - SLIPPAGE_PERCENT)) / 100n;
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 120);
  const abi = saucerPositionManagerAbi;
  const calls = [
    encodeFunctionData({
      abi,
      functionName: "decreaseLiquidity",
      args: [
        {
          tokenSN: position.serial,
          liquidity,
          amount0Min: less(out.amount0),
          amount1Min: less(out.amount1),
          deadline,
        },
      ],
    }),
    encodeFunctionData({
      abi,
      functionName: "collect",
      args: [
        { tokenSN: position.serial, recipient: houseEvm, amount0Max: maxUint128, amount1Max: maxUint128 },
      ],
    }),
  ];
  const client = sdkClient({ network, ...house });
  // Associated natively first: an automatic association inside the collect is charged as EVM gas and ran it out.
  const tokens = await mirror<{ tokens: unknown[] }>(
    `/accounts/${house.accountId}/tokens?token.id=${config.whbar}`,
  );
  if (tokens.tokens.length === 0) {
    const associated = await new TokenAssociateTransaction()
      .setAccountId(house.accountId)
      .setTokenIds([TokenId.fromString(config.whbar)])
      .execute(client);
    console.log("House ↔ WHBAR association:", (await associated.getReceipt(client)).status.toString());
  }
  const before = await hbarOf(house.accountId);
  const sent = await new ContractExecuteTransaction()
    .setContractId(ContractId.fromString(config.saucerswap.v2PositionManager))
    .setGas(DECREASE_GAS)
    .setFunctionParameters(hexToBytes(encodeFunctionData({ abi, functionName: "multicall", args: [calls] })))
    .execute(client);
  const receipt = await sent.getReceipt(client);
  console.log(
    `decrease: ${receipt.status.toString()} · House ${before.toFixed(2)} → ${(await hbarOf(house.accountId)).toFixed(2)} HBAR · ${config.hashscanUrl}/transaction/${sent.transactionId.toString()}`,
  );
  client.close();
  if (receipt.status.toString() === "SUCCESS") await unwrapAll("house");
}
