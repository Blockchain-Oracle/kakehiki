/**
 * Deploys the DeFi jobs' contracts (S04): DcaScheduler and OrderVault on the network's SaucerSwap V2 WHBAR/USDC pool,
 * then lets each one's router take its USDC (`prepare`), and records both in packages/core/src/deployments/jobs.json.
 *
 *  1. Refuses uncommitted contract changes, so the record names the code that went on chain.
 *  2. Reads the pool and both prices first, and stops if the pool is more than the guard's gap off Chainlink's.
 *  3. Prices each creation with the relay's eth_estimateGas (Hedera's real system contracts run there: the USDC
 *     association in each constructor), plus 15%: Hedera charges at least 80% of a limit, so limits stay tight.
 *  4. Confirms each receipt and contract id on the mirror node, and each contract's USDC association.
 *
 * From packages/contracts, with the operator key in the environment (never printed):
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm exec tsx scripts/deploy-jobs.ts --network testnet            # preflight only
 *   pnpm exec tsx scripts/deploy-jobs.ts --network testnet --broadcast
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  dcaSchedulerAbi,
  entityIdToEvmAddress,
  NETWORK_CONFIG,
  NETWORKS,
  orderVaultAbi,
} from "@kakehiki/core";
import {
  contractIdOf,
  EVM_CHAINS,
  publicClient,
  readWhbarUsdcPool,
  tokenRelationship,
  untilMirrored,
  weibarsToHbar,
} from "@kakehiki/hedera";
import { createWalletClient, encodeDeployData, type Hex, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { z } from "zod";

const CONTRACTS_DIR = fileURLToPath(new URL("..", import.meta.url));
const RECORD = fileURLToPath(new URL("../../core/src/deployments/jobs.json", import.meta.url));
const GAS_MARGIN = 115n;
/** Chainlink HBAR/USD: a day's heartbeat plus an hour, as the borrow market's oracle takes it. */
const MAX_AGE_S = 86_400 + 3_600;
const MAX_GAP_BPS = 200;
const MAX_SLIPPAGE_BPS = 100;
const SWEEP_GAS = 3_500_000;
const SWEEP_INTERVAL_S = 3_600;
/** Circle USDC is an infinite-supply HTS token: an allowance up to int64's maximum is accepted. */
const ROUTER_ALLOWANCE = 2n ** 63n - 1n;

const { values } = parseArgs({
  options: { network: { type: "string" }, broadcast: { type: "boolean", default: false } },
});
const network = z.enum(NETWORKS).parse(values.network);
const config = NETWORK_CONFIG[network];

function git(...args: string[]): string {
  const out = spawnSync("git", args, { cwd: CONTRACTS_DIR, encoding: "utf8" });
  if (out.status !== 0) throw new Error(`git ${args.join(" ")}: ${out.stderr}`);
  return out.stdout.trim();
}

function artifact(name: string): Hex {
  const json = JSON.parse(readFileSync(`${CONTRACTS_DIR}/out/${name}.sol/${name}.json`, "utf8")) as {
    bytecode: { object: Hex };
  };
  return json.bytecode.object;
}

async function main() {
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

  const pool = await readWhbarUsdcPool(network);
  if (!pool || pool.liquidity === 0n) throw new Error("The WHBAR/USDC pool has no liquidity in range.");
  const venue = {
    router: entityIdToEvmAddress(config.saucerswap.v2SwapRouter),
    pool: pool.address,
    usdc: entityIdToEvmAddress(config.usdc),
    whbar: entityIdToEvmAddress(config.whbar),
    poolFee: config.saucerswap.whbarUsdcFee,
    feed: config.chainlink.HBAR,
    maxAge: BigInt(MAX_AGE_S),
    maxGapBps: BigInt(MAX_GAP_BPS),
    maxSlippageBps: BigInt(MAX_SLIPPAGE_BPS),
  } as const;
  const gasPrice = await client.getGasPrice();
  // weibars per gas → tinybars per gas, then a sixth over today's price as the reservation's.
  const reserveGasPrice = Number((gasPrice / 10n ** 10n) * 7n) / 6;
  const reserve = BigInt(Math.ceil(reserveGasPrice));
  console.log(
    `${network}: pool ${pool.address} at $${pool.usdPerHbar.toFixed(5)}, gas ${gasPrice / 10n ** 10n} tinybars, reserve ${reserve}`,
  );

  const plans = [
    {
      name: "DcaScheduler" as const,
      data: encodeDeployData({
        abi: dcaSchedulerAbi,
        bytecode: artifact("DcaScheduler"),
        args: [venue, reserve],
      }),
    },
    {
      name: "OrderVault" as const,
      data: encodeDeployData({
        abi: orderVaultAbi,
        bytecode: artifact("OrderVault"),
        args: [venue, BigInt(SWEEP_GAS), reserve, BigInt(SWEEP_INTERVAL_S)],
      }),
    },
  ];
  const balance = await client.getBalance({ address: account.address });
  let total = 0n;
  const priced = [];
  for (const plan of plans) {
    const gas =
      ((await client.estimateGas({ account: account.address, data: plan.data })) * GAS_MARGIN) / 100n;
    total += gas * gasPrice;
    priced.push({ ...plan, gas });
    console.log(`${plan.name}: ${gas} gas, at most ${weibarsToHbar(gas * gasPrice).toFixed(2)} HBAR`);
  }
  console.log(
    `Operator ${account.address}: ${weibarsToHbar(balance).toFixed(2)} HBAR; creations need ${weibarsToHbar(total).toFixed(2)}`,
  );
  // Each prepare is an HTS approve from a contract: about 0.73M gas.
  const prepares = 2n * 900_000n * gasPrice;
  if (balance < total + prepares)
    throw new Error("Not enough HBAR for both creations and their prepare calls.");
  if (!values.broadcast) return;

  const fromBlock = Number(await client.getBlockNumber());
  const deployed: Record<string, { address: Hex; id: string; tx: Hex }> = {};
  for (const plan of priced) {
    const hash = await wallet.sendTransaction({ data: plan.data, gas: plan.gas, chain: EVM_CHAINS[network] });
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== "success" || !receipt.contractAddress)
      throw new Error(`${plan.name} failed: ${hash}`);
    const address = receipt.contractAddress;
    const id = await untilMirrored(`${plan.name} on the mirror node`, () => contractIdOf(network, address));
    const usdc = await untilMirrored(`${plan.name}'s USDC association`, () =>
      tokenRelationship(network, id, config.usdc),
    );
    console.log(`${plan.name}: ${id} (${address}) · ${hash} · USDC associated: ${usdc !== null}`);
    const abi = plan.name === "DcaScheduler" ? dcaSchedulerAbi : orderVaultAbi;
    const prepareGas = await client.estimateContractGas({
      address,
      abi,
      functionName: "prepare",
      args: [ROUTER_ALLOWANCE],
      account: account.address,
    });
    const prepared = await wallet.writeContract({
      address,
      abi,
      functionName: "prepare",
      args: [ROUTER_ALLOWANCE],
      gas: (prepareGas * GAS_MARGIN) / 100n,
      chain: EVM_CHAINS[network],
    });
    const preparedReceipt = await client.waitForTransactionReceipt({ hash: prepared, timeout: 120_000 });
    if (preparedReceipt.status !== "success") throw new Error(`${plan.name} prepare failed: ${prepared}`);
    console.log(`${plan.name}.prepare: ${prepared}`);
    deployed[plan.name] = { address, id, tx: hash };
  }

  const record = JSON.parse(readFileSync(RECORD, "utf8")) as Record<string, unknown>;
  record[network] = {
    commit,
    deployedAt: new Date().toISOString(),
    fromBlock,
    pool: pool.address,
    reserveGasPrice: Number(reserve),
    sweepGas: SWEEP_GAS,
    sweepIntervalS: SWEEP_INTERVAL_S,
    maxGapBps: MAX_GAP_BPS,
    maxSlippageBps: MAX_SLIPPAGE_BPS,
    ...deployed,
  };
  writeFileSync(RECORD, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`Recorded in packages/core/src/deployments/jobs.json`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
