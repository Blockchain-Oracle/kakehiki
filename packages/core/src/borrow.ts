import { z } from "zod";
import borrowFile from "./deployments/borrow.json" with { type: "json" };
import type { EntityId } from "./ids";
import type { Network } from "./networks";

/*
 * The borrow market (S05, F23): Morpho Blue v1.0.0 unchanged, its AdaptiveCurveIrm, our HbarUsdOracle over Chainlink
 * HBAR/USD, one market (WHBAR collateral, Circle USDC loan, LLTV 77%), and the Liquidation guardian's contract.
 * The market was made by packages/contracts/script/DeployMorphoMarket.s.sol (S00 spike, kept); the guardian is
 * written here by packages/contracts/scripts/deploy-guardian.ts once created, prepared and found on the mirror node.
 */

const address = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value) => value as `0x${string}`);
const entity = z
  .string()
  .regex(/^\d+\.\d+\.\d+$/)
  .transform((value) => value as EntityId);
const contract = z.object({ address, id: entity, tx: z.string().regex(/^0x[0-9a-fA-F]{64}$/) });

export const borrowDeploymentSchema = z.object({
  Morpho: z.object({ address, id: entity }),
  irm: address,
  oracle: z.object({ address, id: entity }),
  marketId: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  /** Liquidation loan-to-value, WAD (0.77e18). */
  lltv: z.string().regex(/^\d+$/),
  /** The block the market was created in: the mirror's logs for it start here. */
  marketBlock: z.number().int().nonnegative(),
  guardian: contract
    .extend({ commit: z.string().regex(/^[0-9a-f]{7,40}$/), deployedAt: z.iso.datetime() })
    .nullable(),
});

export type BorrowDeployment = z.infer<typeof borrowDeploymentSchema>;

export const BORROW: Record<Network, BorrowDeployment | null> = z
  .object({ testnet: borrowDeploymentSchema.nullable(), mainnet: borrowDeploymentSchema.nullable() })
  .parse(borrowFile);

/** Health × 10,000, as the guardian contract counts it; 1.0 is Morpho's liquidation line. */
export const HEALTH_BPS = 10_000;

/** The borrow place's and the guardian's fixed rules (flows/defi-jobs.md §3). */
export const BORROW_RULES = {
  /** Health bands on every position card: calm at or above, watch between, at risk under. */
  calmAt: 1.5,
  riskUnder: 1.2,
  /** The lowest health a borrow, a withdrawal or a new position may leave (`borrow-over-limit`). */
  minOpenHealth: 1.1,
  /** The guardian's defaults: act under the trigger, restore the target. */
  trigger: 1.25,
  target: 1.5,
  /** Seconds between a guardian's health checks; every oracle move is caught within one. */
  checkEveryS: 30,
  /** HBAR an owner keeps unwrapped for fees when opening a position. */
  keepHbar: 3,
} as const;

/** Morpho's borrowing limit in USDC for `collateralHbar` at `usdPerHbar`. */
export function maxBorrowUsd(collateralHbar: number, usdPerHbar: number, lltv = 0.77): number {
  return collateralHbar * usdPerHbar * lltv;
}

/** A position's health (Infinity when it owes nothing): its borrowing limit over its debt. */
export function healthOf(collateralHbar: number, debtUsd: number, usdPerHbar: number, lltv = 0.77): number {
  return debtUsd <= 0 ? Number.POSITIVE_INFINITY : maxBorrowUsd(collateralHbar, usdPerHbar, lltv) / debtUsd;
}

/** The HBAR price at which the position reaches health 1.0 (null when it owes nothing or has no collateral). */
export function liquidationPrice(collateralHbar: number, debtUsd: number, lltv = 0.77): number | null {
  return debtUsd > 0 && collateralHbar > 0 ? debtUsd / (collateralHbar * lltv) : null;
}

/** The band a health falls in, for the bar's colour and its words. */
export function healthBand(health: number): "calm" | "watch" | "risk" {
  return health >= BORROW_RULES.calmAt ? "calm" : health >= BORROW_RULES.riskUnder ? "watch" : "risk";
}

/** USDC to repay so health reaches `target` (0 when it is already there). */
export function repayToTarget(
  collateralHbar: number,
  debtUsd: number,
  usdPerHbar: number,
  target: number,
): number {
  return Math.max(0, debtUsd - maxBorrowUsd(collateralHbar, usdPerHbar) / target);
}

/** HBAR to add as collateral so health reaches `target` (0 when it is already there). */
export function collateralToTarget(
  collateralHbar: number,
  debtUsd: number,
  usdPerHbar: number,
  target: number,
): number {
  return Math.max(0, (debtUsd * target) / (usdPerHbar * 0.77) - collateralHbar);
}
