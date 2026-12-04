/**
 * Seeds the House vault with the owner's USDC: approves the vault for exactly the amount on Circle USDC's EVM
 * facade, calls `HouseVault.deposit(amount)` (owner only), and checks cash and principal on chain after. Caps
 * follow NAV, so the limits it prints are what traders can now take. The key is never printed.
 *
 *   set -a; . ~/.secrets/kakehiki/hedera-testnet.env; set +a
 *   pnpm run seed-vault --network testnet --usdc 20
 */
import { parseArgs } from "node:util";
import {
  currentDeployment,
  entityIdToEvmAddress,
  houseVaultAbi,
  NETWORK_CONFIG,
  NETWORKS,
} from "@kakehiki/core";
import { EvmSigner, PRIORITY, publicClient, type SendResult, weibarsToHbar } from "@kakehiki/hedera";
import { erc20Abi, formatUnits, type Hex, isAddressEqual, parseUnits } from "viem";
import { z } from "zod";

const USDC_DECIMALS = 6;

const { values } = parseArgs({ options: { network: { type: "string" }, usdc: { type: "string" } } });
const network = z.enum(NETWORKS).parse(values.network);
const amount = parseUnits(
  z
    .string()
    .regex(/^\d+(\.\d{1,6})?$/)
    .parse(values.usdc),
  USDC_DECIMALS,
);
if (amount <= 0n) throw new Error("--usdc must be more than zero");
const ownerKey = process.env[`HEDERA_${network.toUpperCase()}_OPERATOR_KEY`];
if (!ownerKey) throw new Error(`HEDERA_${network.toUpperCase()}_OPERATOR_KEY is not set`);

const deployment = currentDeployment(network);
if (!deployment) throw new Error(`No deployment on ${network}`);
const owner = new EvmSigner(network, (ownerKey.startsWith("0x") ? ownerKey : `0x${ownerKey}`) as Hex);
if (!isAddressEqual(owner.address, deployment.owner)) {
  throw new Error(`This key is ${owner.address}; ${deployment.version} is owned by ${deployment.owner}`);
}
const client = publicClient(network);
const usdc = { address: entityIdToEvmAddress(NETWORK_CONFIG[network].usdc), abi: erc20Abi } as const;
const vault = { address: deployment.contracts.HouseVault.address, abi: houseVaultAbi } as const;
const usd = (v: bigint) => `${formatUnits(v, USDC_DECIMALS)} USDC`;

function report(what: string, result: SendResult): void {
  if (result.kind === "refused") throw new Error(`${what} refused: ${result.error}`);
  if (!result.success) throw new Error(`${what} reverted on chain: ${result.hash}`);
  console.log(`${what}: ${result.hash} · ${weibarsToHbar(result.feeWeibars).toFixed(4)} HBAR`);
}

const balance = await client.readContract({ ...usdc, functionName: "balanceOf", args: [owner.address] });
if (balance < amount) throw new Error(`The owner holds ${usd(balance)}, less than ${usd(amount)}`);
const [cashBefore, principalBefore] = await Promise.all([
  client.readContract({ ...vault, functionName: "cash" }),
  client.readContract({ ...vault, functionName: "principal" }),
]);

const allowance = await client.readContract({
  ...usdc,
  functionName: "allowance",
  args: [owner.address, vault.address],
});
if (allowance < amount) {
  report(
    `approve ${usd(amount)} to the vault`,
    await owner.send({ ...usdc, functionName: "approve", args: [vault.address, amount] }, PRIORITY.admin),
  );
}
report(
  `deposit ${usd(amount)}`,
  await owner.send({ ...vault, functionName: "deposit", args: [amount] }, PRIORITY.admin),
);

const [cash, principal, limits] = await Promise.all([
  client.readContract({ ...vault, functionName: "cash" }),
  client.readContract({ ...vault, functionName: "principal" }),
  client.readContract({ ...vault, functionName: "limits" }),
]);
if (cash !== cashBefore + amount || principal !== principalBefore + amount) {
  throw new Error(`On chain now: cash ${usd(cash)}, principal ${usd(principal)}`);
}
const [perTrade, perPosition, perSide, openRiskCap, minStake] = limits;
console.log(`${deployment.version} on ${network}: cash ${usd(cash)}, principal ${usd(principal)}`);
console.log(
  `limits: per trade ${usd(perTrade)}, per position ${usd(perPosition)}, per side ${usd(perSide)}, ` +
    `open risk ${usd(openRiskCap)}, min stake ${usd(minStake)}`,
);
