import { z } from "zod";
import mainnetFile from "./deployments/mainnet.json" with { type: "json" };
import testnetFile from "./deployments/testnet.json" with { type: "json" };
import type { EntityId } from "./ids";
import type { Network } from "./networks";

/*
 * The market's contracts on each network, written only by packages/contracts/scripts/deploy.ts after every
 * transaction succeeded and was checked on chain and on the mirror node (D44). Contracts are immutable, so a new
 * version is a new deploy; older versions stay listed so positions in them can still be collected.
 */

const hex = <N extends number>(bytes: N) =>
  z
    .string()
    .regex(new RegExp(`^0x[0-9a-fA-F]{${bytes * 2}}$`))
    .transform((value) => value as `0x${string}`);
const address = hex(20);
const txHash = hex(32);
const entityId = z
  .string()
  .regex(/^\d+\.\d+\.\d+$/)
  .transform((value) => value as EntityId);

const deployedContract = z.object({
  address,
  id: entityId,
  /** Null for a library that was already at its CREATE2 address. */
  tx: txHash.nullable(),
});

export const deploymentSchema = z.object({
  chainId: z.number().int(),
  /** The commit whose contracts were deployed; the deploy refuses uncommitted contract changes. */
  commit: z.string().regex(/^[0-9a-f]{7,40}$/),
  deployedAt: z.iso.datetime(),
  /** The first block with one of these contracts, where the indexer starts. */
  fromBlock: z.number().int().nonnegative(),
  owner: address,
  guardian: address,
  /** The House at deploy; `set-house` points the market at the House agent after, and the indexer has the current one. */
  house: address.nullable(),
  /** σ at deploy, measured from the oracle just before; the House agent moves it after. */
  sigmaBps: z.object({ BTC: z.number().int(), ETH: z.number().int(), HBAR: z.number().int() }),
  contracts: z.object({
    RoundBook: deployedContract,
    HouseVault: deployedContract,
    PriceGate: deployedContract,
    AgentPolicy: deployedContract,
    LivePricing: deployedContract,
  }),
});

export const deploymentsFileSchema = z.object({
  current: z.string().nullable(),
  versions: z.record(z.string(), deploymentSchema),
});

export type Deployment = z.infer<typeof deploymentSchema>;
export type DeploymentsFile = z.infer<typeof deploymentsFileSchema>;

export const DEPLOYMENTS: Record<Network, DeploymentsFile> = {
  testnet: deploymentsFileSchema.parse(testnetFile),
  mainnet: deploymentsFileSchema.parse(mainnetFile),
};

/** The version new activity goes to, or null before the first deploy. */
export function currentDeployment(network: Network): (Deployment & { version: string }) | null {
  const { current, versions } = DEPLOYMENTS[network];
  const deployment = current === null ? undefined : versions[current];
  return current !== null && deployment ? { ...deployment, version: current } : null;
}
