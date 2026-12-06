/**
 * Deploys the Liquidation guardian's contract (S05) on the network's borrow market, lets Morpho take the USDC and WHBAR
 * it passes through (`prepare`), and records it in packages/core/src/deployments/borrow.json.
 *
 *  1. Refuses uncommitted contract changes, so the record names the code that went on chain.
 *  2. Prices the creation with the relay's eth_estimateGas (Hedera's real system contract runs there: the USDC and
 *     WHBAR associations in the constructor), plus 15%: Hedera charges at least 80% of a limit.
 *  3. Confirms the receipt and contract id on the mirror node, and both token associations.
 *
 * From packages/contracts, with the operator key in the environment (never printed):
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm exec tsx scripts/deploy-guardian.ts --network testnet            # preflight only
 *   pnpm exec tsx scripts/deploy-guardian.ts --network testnet --broadcast
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { BORROW, entityIdToEvmAddress, morphoGuardianAbi, NETWORK_CONFIG, NETWORKS } from "@kakehiki/core";
import {
  contractIdOf,
  EVM_CHAINS,
  publicClient,
  tokenRelationship,
  untilMirrored,
  weibarsToHbar,
} from "@kakehiki/hedera";
import { createWalletClient, encodeDeployData, type Hex, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { z } from "zod";

const CONTRACTS_DIR = fileURLToPath(new URL("..", import.meta.url));
const RECORD = fileURLToPath(new URL("../../core/src/deployments/borrow.json", import.meta.url));
const GAS_MARGIN = 115n;
/** The most an HTS allowance holds (int64), so the standing allowance to Morpho never runs out. */
const STANDING = 2n ** 63n - 1n;

const { values } = parseArgs({
  options: { network: { type: "string" }, broadcast: { type: "boolean", default: false } },
});
const network = z.enum(NETWORKS).parse(values.network);
const config = NETWORK_CONFIG[network];
const market = BORROW[network];

function git(...args: string[]): string {
  const out = spawnSync("git", args, { cwd: CONTRACTS_DIR, encoding: "utf8" });
  if (out.status !== 0) throw new Error(`git ${args.join(" ")}: ${out.stderr}`);
  return out.stdout.trim();
}

async function main() {
  if (!market) throw new Error(`No borrow market on ${network}: run DeployMorphoMarket.s.sol first.`);
  if (git("status", "--porcelain", "src")) throw new Error("Commit the contract changes first.");
  const built = spawnSync("forge", ["build"], { cwd: CONTRACTS_DIR, encoding: "utf8" });
  if (built.status !== 0) throw new Error(built.stderr);
  const commit = git("rev-parse", "--short", "HEAD");

  const key = process.env[`HEDERA_${network.toUpperCase()}_OPERATOR_KEY`];
  if (!key) throw new Error(`HEDERA_${network.toUpperCase()}_OPERATOR_KEY is not set`);
  const account = privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as Hex);
  const client = publicClient(network);
  const wallet = createWalletClient({
    account,
    chain: EVM_CHAINS[network],
    transport: http(config.relayUrl),
  });

  const bytecode = (
    JSON.parse(readFileSync(`${CONTRACTS_DIR}/out/MorphoGuardian.sol/MorphoGuardian.json`, "utf8")) as {
      bytecode: { object: Hex };
    }
  ).bytecode.object;
  const params = {
    loanToken: entityIdToEvmAddress(config.usdc),
    collateralToken: entityIdToEvmAddress(config.whbar),
    oracle: market.oracle.address,
    irm: market.irm,
    lltv: BigInt(market.lltv),
  } as const;
  const data = encodeDeployData({ abi: morphoGuardianAbi, bytecode, args: [market.Morpho.address, params] });
  const gasPrice = await client.getGasPrice();
  const gas = ((await client.estimateGas({ account: account.address, data })) * GAS_MARGIN) / 100n;
  const balance = await client.getBalance({ address: account.address });
  // The prepare call is two HTS approves from a contract: about 1.5M gas.
  const need = (gas + 1_800_000n) * gasPrice;
  console.log(
    `${network}: MorphoGuardian ${gas} gas; operator ${weibarsToHbar(balance).toFixed(2)} HBAR, needs ${weibarsToHbar(need).toFixed(2)}`,
  );
  if (balance < need) throw new Error("Not enough HBAR for the creation and its prepare call.");
  if (!values.broadcast) return;

  const hash = await wallet.sendTransaction({ data, gas, chain: EVM_CHAINS[network] });
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success" || !receipt.contractAddress)
    throw new Error(`MorphoGuardian failed: ${hash}`);
  const address = receipt.contractAddress;
  const id = await untilMirrored("MorphoGuardian on the mirror node", () => contractIdOf(network, address));
  for (const token of [config.usdc, config.whbar]) {
    await untilMirrored(`MorphoGuardian's ${token} association`, () => tokenRelationship(network, id, token));
  }
  console.log(`MorphoGuardian: ${id} (${address}) · ${hash} · USDC and WHBAR associated`);

  const prepareGas = await client.estimateContractGas({
    address,
    abi: morphoGuardianAbi,
    functionName: "prepare",
    args: [STANDING],
    account: account.address,
  });
  const prepared = await wallet.writeContract({
    address,
    abi: morphoGuardianAbi,
    functionName: "prepare",
    args: [STANDING],
    gas: (prepareGas * GAS_MARGIN) / 100n,
    chain: EVM_CHAINS[network],
  });
  const preparedReceipt = await client.waitForTransactionReceipt({ hash: prepared, timeout: 120_000 });
  if (preparedReceipt.status !== "success") throw new Error(`MorphoGuardian.prepare failed: ${prepared}`);
  console.log(`MorphoGuardian.prepare: ${prepared}`);

  const record = JSON.parse(readFileSync(RECORD, "utf8")) as Record<string, Record<string, unknown>>;
  const entry = record[network];
  if (!entry) throw new Error(`borrow.json has no ${network} market`);
  entry.guardian = { address, id, tx: hash, commit, deployedAt: new Date().toISOString() };
  writeFileSync(RECORD, `${JSON.stringify(record, null, 2)}\n`);
  console.log("Recorded in packages/core/src/deployments/borrow.json");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
