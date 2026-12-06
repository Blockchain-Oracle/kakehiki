import { z } from "zod";
import jobsFile from "./deployments/jobs.json" with { type: "json" };
import type { EntityId } from "./ids";
import type { Network } from "./networks";

/*
 * The DeFi jobs' contracts (S04): Smart DCA's scheduler and the order vault, each on its network's SaucerSwap V2
 * WHBAR/USDC pool. Written only by packages/contracts/scripts/deploy-jobs.ts once both were created, prepared and
 * found on the mirror node. Separate from the market's versions: neither holds positions in rounds.
 */

const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value) => value as `0x${string}`);
const contract = z.object({
  address,
  id: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .transform((value) => value as EntityId),
  tx: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
});

export const jobsDeploymentSchema = z.object({
  commit: z.string().regex(/^[0-9a-f]{7,40}$/),
  deployedAt: z.iso.datetime(),
  fromBlock: z.number().int().nonnegative(),
  pool: address,
  /** Tinybars per unit of gas a scheduled run reserves from its deposit. */
  reserveGasPrice: z.number().int().positive(),
  /** Gas one order-vault sweep run may use. */
  sweepGas: z.number().int().positive(),
  sweepIntervalS: z.number().int().positive(),
  maxGapBps: z.number().int().positive(),
  maxSlippageBps: z.number().int().positive(),
  DcaScheduler: contract,
  OrderVault: contract,
});

export type JobsDeployment = z.infer<typeof jobsDeploymentSchema>;

export const JOBS: Record<Network, JobsDeployment | null> = z
  .object({ testnet: jobsDeploymentSchema.nullable(), mainnet: jobsDeploymentSchema.nullable() })
  .parse(jobsFile);

/** Smart DCA's fixed rules, as DcaScheduler enforces them. */
export const DCA_RULES = {
  /** Seconds after a due buy that the Hedera schedule backstop buys at base size if the agent hasn't acted. */
  graceS: 600,
  /** Seconds before a due buy the agent may act. */
  earlyS: 120,
  minPeriodS: 600,
  /** Gas a backstop run may use: its buy and the next booking (Hedera's schedule call alone is about 1.41M). */
  backstopGas: 2_600_000,
} as const;

/** A plan's first buy: the next `atUtcHour`:00 at least ten minutes away (hourly plans: the next whole hour). */
export function dcaFirstDue(periodS: number, atUtcHour: number, nowMs = Date.now()): number {
  const now = Math.floor(nowMs / 1000);
  const soonest = now + 600;
  if (periodS <= 3_600) return Math.ceil(soonest / 3_600) * 3_600;
  const day = Math.floor(soonest / 86_400) * 86_400;
  const at = day + atUtcHour * 3_600;
  return at >= soonest ? at : at + 86_400;
}

/** The HBAR, in tinybars, a new plan deposits for its backstop runs at the contract's reserve gas price. */
export function dcaDepositTinybars(reserveGasPrice: number, runs: number): bigint {
  return BigInt(DCA_RULES.backstopGas) * BigInt(reserveGasPrice) * BigInt(runs);
}
