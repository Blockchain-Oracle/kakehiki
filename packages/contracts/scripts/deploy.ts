/**
 * Deploys the market to a Hedera network and records it in packages/core (D44, S01 acceptance #2).
 *
 *  1. Refuses uncommitted contract changes, so the record names the code that went on chain.
 *  2. Dry-runs script/Deploy.s.sol on a fork; its sizes and wiring checks run there, before anything is sent.
 *  3. Prices every transaction: creations by the relay's `eth_estimateGas`, which runs Hedera's real system
 *     contracts (Forge's local EVM sees 0x167 as `0xfe`, so its estimate for the vault's USDC association is
 *     about a billion gas), calls by Forge's own simulation. Refuses any transaction over Hedera's 15M gas and a
 *     balance that can't cover every limit at the fee Forge offers.
 *  4. With --broadcast, sends them one at a time (`--slow`), letting the relay estimate each (`--skip-simulation`).
 *  5. Confirms every receipt, each contract's code and wiring on chain, each contract's id on the mirror node and
 *     the vault's own USDC association (made in its constructor, not an automatic one).
 *  6. Only then writes the next version to packages/core/src/deployments/<network>.json and makes it current.
 *
 * From packages/contracts, with the network's operator key in the environment (it is never printed or logged):
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm run deploy:testnet --sigma 14058,14004,13511            # dry run and gas preflight
 *   pnpm run deploy:testnet --sigma 14058,14004,13511 --broadcast
 * σ is in basis points per asset (BTC, ETH, HBAR), measured from the oracle just before the deploy.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  ASSETS,
  type Deployment,
  deploymentsFileSchema,
  type EntityId,
  entityIdToEvmAddress,
  MARKET,
  NETWORK_CONFIG,
  NETWORKS,
} from "@kakehiki/core";
import {
  contractIdOf,
  MAX_RUNTIME_BYTES,
  MAX_TX_GAS,
  publicClient,
  tokenRelationship,
  untilMirrored,
  weibarsToHbar,
} from "@kakehiki/hedera";
import { getAddress, type Hex, isAddressEqual, parseAbi, zeroAddress } from "viem";
import { z } from "zod";

const CONTRACTS_DIR = fileURLToPath(new URL("..", import.meta.url));
const SCRIPT = "script/Deploy.s.sol";
/** Forge's default `--gas-estimate-multiplier`; it applies it to the relay's estimates too. */
const GAS_MULTIPLIER_PERCENT = 130n;
/** Forge offers a max fee of twice the base fee; the relay wants limit × that fee in the balance up front. */
const MAX_FEE_FACTOR = 2n;
const CONTRACT_NAMES = ["PriceGate", "HouseVault", "AgentPolicy", "RoundBook"] as const;

/** The parts of Forge's broadcast record this reads (broadcast/<script>/<chain>/[dry-run/]run-latest.json). */
const hexString = z.string().regex(/^0x[0-9a-fA-F]*$/) as unknown as z.ZodType<Hex>;
const runSchema = z.object({
  transactions: z.array(
    z.object({
      hash: hexString.nullable(),
      transactionType: z.enum(["CREATE", "CREATE2", "CALL"]),
      contractName: z.string().nullable(),
      contractAddress: hexString.nullable(),
      function: z.string().nullable(),
      transaction: z.object({
        from: hexString,
        to: hexString.nullable().optional(),
        gas: hexString.nullable().optional(),
        input: hexString,
      }),
    }),
  ),
  receipts: z
    .array(z.object({ transactionHash: hexString, status: z.string(), blockNumber: hexString }))
    .default([]),
  libraries: z.array(z.string()).default([]),
  pending: z.array(z.string()).default([]),
});

const { values } = parseArgs({
  options: {
    network: { type: "string" },
    sigma: { type: "string" },
    broadcast: { type: "boolean", default: false },
  },
});
const network = z.enum(NETWORKS).parse(values.network);
const net = NETWORK_CONFIG[network];
const sigmaBps = z
  .array(z.coerce.number().int().min(MARKET.minSigmaBps).max(MARKET.maxSigmaBps))
  .length(ASSETS.length)
  .parse(values.sigma?.split(",") ?? []);
const client = publicClient(network);

// ───────────────────────────── 1. the code being deployed ─────────────────────────────

const dirty = git(["status", "--porcelain", "--", "src", "script", "config", "foundry.toml"]);
if (values.broadcast && dirty !== "") {
  fail(`Commit the contract changes first, so the record names the deployed code:\n${dirty}`);
}
const commit = git(["rev-parse", "--short", "HEAD"]);

// ───────────────────────────── 2. dry run ─────────────────────────────

const forgeEnv = { ...process.env, KAKEHIKI_SIGMA_BPS: sigmaBps.join(",") };
forge([]);
const plan = readRun(`broadcast/Deploy.s.sol/${net.chainId}/dry-run/run-latest.json`);

// ───────────────────────────── 3. gas preflight ─────────────────────────────

const from = getAddress(
  plan.transactions[0]?.transaction.from ?? fail("The dry run planned no transactions"),
);
const [gasPrice, balance] = await Promise.all([client.getGasPrice(), client.getBalance({ address: from })]);
let totalLimit = 0n;
let totalCost = 0n;
console.log(`\nGas preflight on ${network} at ${gasPrice / 10n ** 9n} gwei (deployer ${from}):`);
for (const tx of plan.transactions) {
  const name = tx.function ? `${tx.contractName}.${tx.function.split("(")[0]}` : (tx.contractName ?? "?");
  let used: bigint;
  if (tx.transactionType === "CALL") {
    // Forge's simulation is right for plain calls; its figure already carries its multiplier.
    used =
      (BigInt(tx.transaction.gas ?? fail(`No gas estimate for ${name}`)) * 100n) / GAS_MULTIPLIER_PERCENT;
  } else {
    used = await client.estimateGas({
      account: from,
      to: tx.transaction.to ?? undefined,
      data: tx.transaction.input,
    });
  }
  const limit = (used * GAS_MULTIPLIER_PERCENT) / 100n;
  if (limit > MAX_TX_GAS) fail(`${name} needs ${limit} gas, over Hedera's ${MAX_TX_GAS} per transaction`);
  totalLimit += limit;
  totalCost += used * gasPrice;
  console.log(
    `  ${name.padEnd(28)} ${used.toString().padStart(10)} gas  ≈ ${weibarsToHbar(used * gasPrice).toFixed(2)} HBAR`,
  );
}
const upFront = totalLimit * gasPrice * MAX_FEE_FACTOR;
console.log(
  `  total ≈ ${weibarsToHbar(totalCost).toFixed(2)} HBAR charged (only gas used is charged, HIP-1249); ` +
    `${weibarsToHbar(upFront).toFixed(2)} HBAR must be held up front; balance ${weibarsToHbar(balance).toFixed(2)} HBAR`,
);
if (balance < upFront) fail("The deployer's balance doesn't cover the transactions' limits");
if (!values.broadcast) {
  console.log("\nPreflight passed. Add --broadcast to deploy.");
  process.exit(0);
}

// ───────────────────────────── 4. broadcast ─────────────────────────────

const startedAt = Date.now();
forge(["--broadcast", "--skip-simulation", "--slow"]);
const runFile = `broadcast/Deploy.s.sol/${net.chainId}/run-latest.json`;
if (statSync(`${CONTRACTS_DIR}/${runFile}`).mtimeMs < startedAt)
  fail(`${runFile} wasn't written by this run`);
const run = readRun(runFile);

// ───────────────────────────── 5. checks ─────────────────────────────

if (run.pending.length > 0) fail(`Transactions still pending: ${run.pending.join(", ")}`);
if (run.receipts.length !== run.transactions.length) {
  fail(`${run.transactions.length} transactions but ${run.receipts.length} receipts`);
}
for (const [i, tx] of run.transactions.entries()) {
  const receipt = run.receipts[i];
  if (receipt?.transactionHash !== tx.hash || receipt.status !== "0x1") {
    fail(`${tx.contractName ?? "?"} ${tx.function ?? ""} failed: ${tx.hash}`);
  }
}

const created = new Map(
  run.transactions
    .filter((tx) => tx.transactionType !== "CALL" && tx.contractName && tx.contractAddress)
    .map((tx) => [
      tx.contractName as string,
      { address: getAddress(tx.contractAddress as Hex), tx: tx.hash },
    ]),
);
const library =
  run.libraries.find((l) => l.split(":")[1] === "LivePricing") ?? fail("LivePricing isn't linked");
const livePricing = getAddress(library.split(":")[2] as Hex);
const addressOf = (name: (typeof CONTRACT_NAMES)[number]) =>
  created.get(name)?.address ?? fail(`${name} wasn't created`);
const [gate, vault, policy, book] = CONTRACT_NAMES.map(addressOf) as [Hex, Hex, Hex, Hex];
const everything: (readonly [string, Hex])[] = [
  ...CONTRACT_NAMES.map((name) => [name, addressOf(name)] as const),
  ["LivePricing", livePricing],
];

for (const [name, address] of everything) {
  const code = await client.getCode({ address });
  const bytes = code ? (code.length - 2) / 2 : 0;
  if (bytes === 0 || bytes > MAX_RUNTIME_BYTES) fail(`${name} at ${address} has ${bytes} bytes of code`);
}

const abi = parseAbi([
  "function book() view returns (address)",
  "function USDC() view returns (address)",
  "function OWNER() view returns (address)",
  "function guardian() view returns (address)",
  "function house() view returns (address)",
  "function VAULT() view returns (address)",
  "function GATE() view returns (address)",
  "function POLICY() view returns (address)",
  "function sigmaBps(uint8) view returns (uint16)",
]);
type AddressGetter = "book" | "USDC" | "OWNER" | "guardian" | "house" | "VAULT" | "GATE" | "POLICY";
const read = (address: Hex, functionName: AddressGetter) =>
  client.readContract({ address, abi, functionName }) as Promise<Hex>;
const owner = await read(book, "OWNER");
const guardian = await read(vault, "guardian");
const house = await read(vault, "house");
const wiring: [string, Hex, Hex][] = [
  ["vault.book", await read(vault, "book"), book],
  ["policy.book", await read(policy, "book"), book],
  ["book.VAULT", await read(book, "VAULT"), vault],
  ["book.GATE", await read(book, "GATE"), gate],
  ["book.POLICY", await read(book, "POLICY"), policy],
  ["vault.USDC", await read(vault, "USDC"), entityIdToEvmAddress(net.usdc)],
  ["vault.OWNER", await read(vault, "OWNER"), owner],
  ["book.house", await read(book, "house"), house],
];
for (const [what, actual, expected] of wiring) {
  if (!isAddressEqual(actual, expected)) fail(`${what} is ${actual}, expected ${expected}`);
}
for (const [a, asset] of ASSETS.entries()) {
  const onChain = await client.readContract({ address: book, abi, functionName: "sigmaBps", args: [a] });
  if (onChain !== sigmaBps[a]) fail(`σ for ${asset} is ${onChain} on chain, expected ${sigmaBps[a]}`);
}

const ids: Record<string, EntityId> = Object.fromEntries(
  await Promise.all(
    everything.map(
      async ([name, address]) =>
        [name, await untilMirrored(`${name} ${address}`, () => contractIdOf(network, address))] as const,
    ),
  ),
);
const association = await untilMirrored("the vault's USDC association", () =>
  tokenRelationship(network, ids.HouseVault ?? fail("No id for the vault"), net.usdc),
);
if (association.automatic_association)
  fail("The vault's USDC association is automatic; its constructor's failed");

// ───────────────────────────── 6. record ─────────────────────────────

const recordPath = fileURLToPath(new URL(`../../core/src/deployments/${network}.json`, import.meta.url));
const file = deploymentsFileSchema.parse(JSON.parse(readFileSync(recordPath, "utf8")));
const version = `v${Object.keys(file.versions).length + 1}`;
const contract = (name: string, address: Hex) => ({
  address,
  id: ids[name] ?? fail(`No id for ${name}`),
  tx: created.get(name)?.tx ?? null,
});
const deployment: Deployment = {
  chainId: net.chainId,
  commit,
  deployedAt: new Date(startedAt).toISOString(),
  fromBlock: Math.min(...run.receipts.map((r) => Number(BigInt(r.blockNumber)))),
  owner,
  guardian,
  house: isAddressEqual(house, zeroAddress) ? null : house,
  sigmaBps: { BTC: sigmaBps[0] as number, ETH: sigmaBps[1] as number, HBAR: sigmaBps[2] as number },
  contracts: {
    RoundBook: contract("RoundBook", book),
    HouseVault: contract("HouseVault", vault),
    PriceGate: contract("PriceGate", gate),
    AgentPolicy: contract("AgentPolicy", policy),
    LivePricing: contract("LivePricing", livePricing),
  },
};
file.versions[version] = deployment;
file.current = version;
writeFileSync(recordPath, `${JSON.stringify(deploymentsFileSchema.parse(file), null, 2)}\n`);

console.log(
  `\n${network} ${version} recorded in packages/core/src/deployments/${network}.json (commit ${commit}):`,
);
for (const [name, c] of Object.entries(deployment.contracts)) {
  console.log(`  ${name.padEnd(12)} ${c.id.padEnd(14)} ${c.address}  ${net.hashscanUrl}/contract/${c.id}`);
}

// ───────────────────────────── helpers ─────────────────────────────

function forge(extra: string[]): void {
  const result = spawnSync("forge", ["script", SCRIPT, "--rpc-url", net.relayUrl, ...extra], {
    cwd: CONTRACTS_DIR,
    env: forgeEnv,
    stdio: "inherit",
  });
  if (result.status !== 0) fail(`forge script exited with ${result.status}; nothing was recorded`);
}

function git(args: string[]): string {
  const result = spawnSync("git", args, { cwd: CONTRACTS_DIR, encoding: "utf8" });
  if (result.status !== 0) fail(`git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout.trim();
}

function readRun(path: string) {
  return runSchema.parse(JSON.parse(readFileSync(`${CONTRACTS_DIR}/${path}`, "utf8")));
}

function fail(message: string): never {
  console.error(`\nDeploy stopped: ${message}`);
  process.exit(1);
}
