/**
 * What every owner script shares: the deployment's owner as an EVM signer, from HEDERA_<NET>_OPERATOR_KEY (checked
 * against the deployment record, so a wrong key stops before sending anything), and one line per transaction.
 * The key is never printed. Scripts act on the current version unless they name an earlier one.
 */
import { currentDeployment, DEPLOYMENTS, type Deployment, type Network } from "@kakehiki/core";
import { EvmSigner, type SendResult, weibarsToHbar } from "@kakehiki/hedera";
import { type Hex, isAddressEqual } from "viem";

export function ownerOf(
  network: Network,
  version?: string,
): {
  owner: EvmSigner;
  deployment: Deployment & { version: string };
} {
  const key = process.env[`HEDERA_${network.toUpperCase()}_OPERATOR_KEY`];
  if (!key) throw new Error(`HEDERA_${network.toUpperCase()}_OPERATOR_KEY is not set`);
  const named = version === undefined ? undefined : DEPLOYMENTS[network].versions[version];
  if (version !== undefined && !named) throw new Error(`No ${version} on ${network}`);
  const deployment = named && version ? { ...named, version } : currentDeployment(network);
  if (!deployment) throw new Error(`No deployment on ${network}`);
  const owner = new EvmSigner(network, (key.startsWith("0x") ? key : `0x${key}`) as Hex);
  if (!isAddressEqual(owner.address, deployment.owner)) {
    throw new Error(`This key is ${owner.address}; ${deployment.version} is owned by ${deployment.owner}`);
  }
  return { owner, deployment };
}

/** Prints a mined transaction and its fee; throws if the relay refused it or it reverted. */
export function report(what: string, result: SendResult): Extract<SendResult, { kind: "mined" }> {
  if (result.kind === "refused") throw new Error(`${what} refused: ${result.error}`);
  if (!result.success) throw new Error(`${what} reverted on chain: ${result.hash}`);
  console.log(`${what}: ${result.hash} · ${weibarsToHbar(result.feeWeibars).toFixed(4)} HBAR`);
  return result;
}
