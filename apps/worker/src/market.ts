import {
  ASSETS,
  type Asset,
  currentDeployment,
  type Deployment,
  type EntityId,
  type Network,
  SUPRA_PAIRS,
} from "@kakehiki/core";
import { accountInfo, type Operator } from "@kakehiki/hedera";
import type { Hex } from "viem";

/** The market as deployed on one network: what the indexer reads and the keeper drives. */
export interface Market {
  network: Network;
  version: string;
  contracts: Deployment["contracts"];
  /** Where the indexer starts on a fresh database: just before the deploy. */
  startTimestamp: string;
}

/** The current deployment on `network`, or null before the first deploy there. */
export function marketOf(network: Network): Market | null {
  const deployment = currentDeployment(network);
  if (!deployment) return null;
  const deployedS = Math.floor(Date.parse(deployment.deployedAt) / 1000) - 60;
  return {
    network,
    version: deployment.version,
    contracts: deployment.contracts,
    startTimestamp: `${deployedS}.000000000`,
  };
}

/** A Hedera account the worker signs for: the House agent (keeper), the archiver or the test funder, each with its own key. */
export interface Role extends Operator {
  /** Its HCS topic: the House agent's decisions, or the archiver's boundary proofs. */
  topicId: EntityId | null;
}

/**
 * Keys come from the environment, one set per role and network:
 * KAKEHIKI_HOUSE_TESTNET_ACCOUNT, KAKEHIKI_HOUSE_TESTNET_KEY, KAKEHIKI_HOUSE_TESTNET_TOPIC (and ARCHIVER, MAINNET).
 * A role without its account and key doesn't run on that network; the poller and indexer still do.
 */
export function roleFromEnv(role: "HOUSE" | "ARCHIVER" | "FUNDER" | "AGENTS", network: Network): Role | null {
  const prefix = `KAKEHIKI_${role}_${network.toUpperCase()}`;
  const accountId = process.env[`${prefix}_ACCOUNT`];
  const key = process.env[`${prefix}_KEY`];
  if (!accountId || !key) return null;
  if (!/^\d+\.\d+\.\d+$/.test(accountId)) throw new Error(`${prefix}_ACCOUNT is not an account id`);
  const topic = process.env[`${prefix}_TOPIC`];
  return {
    network,
    accountId: accountId as EntityId,
    privateKey: (key.startsWith("0x") ? key : `0x${key}`) as Hex,
    topicId: topic ? (topic as EntityId) : null,
  };
}

/**
 * Fails the boot when a role's key isn't its account's: a wrong key would sign from an address nobody funded,
 * or that the contracts don't know as the House. Returns the account's HBAR balance (tinybars) for the log.
 */
export async function checkRole(name: string, role: Role, signerAddress: Hex): Promise<number> {
  const account = await accountInfo(role.network, role.accountId);
  if (!account) throw new Error(`${name} account ${role.accountId} isn't on ${role.network}`);
  if (account.evmAddress !== signerAddress.toLowerCase()) {
    throw new Error(
      `${name} key signs as ${signerAddress}, but account ${role.accountId} is ${account.evmAddress ?? "a non-ECDSA account"}`,
    );
  }
  return account.tinybars;
}

const ASSET_BY_PAIR = new Map<number, Asset>(ASSETS.map((asset) => [SUPRA_PAIRS[asset], asset]));

export function assetOfPair(pair: number): Asset | null {
  return ASSET_BY_PAIR.get(pair) ?? null;
}

/** The contracts' asset index (0 BTC, 1 ETH, 2 HBAR). */
export function assetIndex(asset: Asset): number {
  return ASSETS.indexOf(asset);
}

export function assetAt(index: number): Asset {
  const asset = ASSETS[index];
  if (!asset) throw new Error(`No asset at index ${index}`);
  return asset;
}
