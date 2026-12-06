/**
 * The borrow place's arithmetic, kept pure: a position after a change (health, liquidation price, borrowing room), the
 * checks every action makes before it reaches a wallet, and the signatures each one needs. Morpho's own math
 * (`packages/core/src/borrow.ts`), so the preview and the chain agree.
 */
import {
  BORROW_RULES,
  type Condition,
  condition,
  healthBand,
  healthOf,
  liquidationPrice,
  maxBorrowUsd,
  type Network,
} from "@kakehiki/core";

export type BorrowMode = "open" | "add" | "borrow" | "repay" | "withdraw" | "close";

export interface PositionNumbers {
  collateralHbar: number;
  debtUsd: number;
}

export interface Preview extends PositionNumbers {
  health: number | null;
  liquidationPrice: number | null;
  /** USDC the position could still borrow and stay at the opening floor (health 1.10). */
  roomUsd: number;
}

/** What one action changes: HBAR in or out of the collateral, USDC borrowed or repaid. */
export interface Change {
  hbarIn?: number;
  hbarOut?: number;
  borrowUsd?: number;
  repayUsd?: number;
}

const cents = (n: number) => Math.max(0, Math.floor(n * 100) / 100);
const hundredths = (n: number) => Math.max(0, Math.floor(n * 100) / 100);

export function previewOf(
  position: PositionNumbers | null,
  change: Change,
  usdPerHbar: number,
  lltv: number,
): Preview {
  const collateralHbar = Math.max(
    0,
    (position?.collateralHbar ?? 0) + (change.hbarIn ?? 0) - (change.hbarOut ?? 0),
  );
  const debtUsd = Math.max(0, (position?.debtUsd ?? 0) + (change.borrowUsd ?? 0) - (change.repayUsd ?? 0));
  const health = debtUsd > 0 ? healthOf(collateralHbar, debtUsd, usdPerHbar, lltv) : null;
  return {
    collateralHbar,
    debtUsd,
    health,
    liquidationPrice: liquidationPrice(collateralHbar, debtUsd, lltv),
    roomUsd: cents(maxBorrowUsd(collateralHbar, usdPerHbar, lltv) / BORROW_RULES.minOpenHealth - debtUsd),
  };
}

/** The most HBAR that can leave the collateral and keep health at the floor. */
export function maxWithdrawHbar(position: PositionNumbers, usdPerHbar: number, lltv: number): number {
  if (position.debtUsd <= 0) return hundredths(position.collateralHbar);
  const needed = (position.debtUsd * BORROW_RULES.minOpenHealth) / (usdPerHbar * lltv);
  return hundredths(position.collateralHbar - needed);
}

/** Where the bar's marker sits, 0–1 across 0.8 … 2.0 (a healthier position pins to the right). */
export function barPosition(health: number | null): number {
  if (health === null) return 1;
  return Math.min(1, Math.max(0, (health - 0.8) / 1.2));
}

export type Band = ReturnType<typeof healthBand> | "liquidatable" | "none";
export function bandOf(health: number | null): Band {
  if (health === null) return "none";
  if (health < 1) return "liquidatable";
  return healthBand(health);
}

/** Fixed amounts an action is checked against: what the owner holds and what the market can lend. */
export interface Limits {
  freeHbar: number;
  usdcHeld: number;
  liquidityUsd: number;
  usdPerHbar: number;
  lltv: number;
}

/**
 * The first reason this action can't go ahead, as the graph words it (`borrow-over-limit`, `borrow-no-liquidity`,
 * `withdraw-over-health`), or a plain shortfall of the owner's own funds.
 */
export function checkAction(
  network: Network,
  mode: BorrowMode,
  position: PositionNumbers | null,
  change: Change,
  limits: Limits,
): { condition: Condition | null; short: "hbar" | "usdc" | null } {
  const after = previewOf(position, change, limits.usdPerHbar, limits.lltv);
  if ((change.hbarIn ?? 0) > limits.freeHbar + 1e-9) return { condition: null, short: "hbar" };
  if ((change.repayUsd ?? 0) > limits.usdcHeld + 1e-9 && mode !== "close")
    return { condition: null, short: "usdc" };
  const borrow = change.borrowUsd ?? 0;
  if (borrow > 0) {
    if (borrow > limits.liquidityUsd + 1e-9) {
      const available = `$${cents(limits.liquidityUsd).toFixed(2)}`;
      return { condition: condition("borrow-no-liquidity", network, { available }), short: null };
    }
    if (after.health !== null && after.health < BORROW_RULES.minOpenHealth) {
      const before = previewOf(position, { hbarIn: change.hbarIn }, limits.usdPerHbar, limits.lltv);
      const max = `$${before.roomUsd.toFixed(2)}`;
      return {
        condition: condition("borrow-over-limit", network, { lltv: Math.round(limits.lltv * 100), max }),
        short: null,
      };
    }
  }
  if (
    (change.hbarOut ?? 0) > 0 &&
    mode !== "close" &&
    after.health !== null &&
    after.health < BORROW_RULES.minOpenHealth
  ) {
    const max = position ? maxWithdrawHbar(position, limits.usdPerHbar, limits.lltv) : 0;
    return {
      condition: condition("withdraw-over-health", network, {
        health: after.health.toFixed(2),
        max: `${max.toFixed(2)} HBAR`,
      }),
      short: null,
    };
  }
  return { condition: null, short: null };
}

export type StepId =
  | "allow-usdc"
  | "allow-whbar"
  | "wrap"
  | "collateral-limit"
  | "collateral"
  | "borrow"
  | "repay-limit"
  | "repay"
  | "withdraw"
  | "unwrap-limit"
  | "unwrap";

export interface Step {
  id: StepId;
  /** HBAR for wrap, collateral, withdraw and unwrap; USDC for borrow and repay. */
  amount: number;
}

/** What the owner's account holds now, for which signatures it still needs. */
export interface Holdings {
  whbarHeld: number;
  /** Whether the account can take each token in (associated, or a free auto-association slot). */
  takesUsdc: boolean;
  takesWhbar: boolean;
}

/**
 * The signatures an action needs, in order. Collateral: WHBAR the account already holds is posted first, so a flow cut
 * short after its wrap carries on without wrapping twice. Close repays by shares (no interest dust), then withdraws
 * everything and unwraps it.
 */
export function stepsFor(
  mode: BorrowMode,
  change: Change,
  holdings: Holdings,
  position: PositionNumbers | null,
): Step[] {
  const steps: Step[] = [];
  const hbarIn = change.hbarIn ?? 0;
  if (hbarIn > 0) {
    if (!holdings.takesWhbar) steps.push({ id: "allow-whbar", amount: 0 });
    const toWrap = Math.max(0, hbarIn - holdings.whbarHeld);
    if (toWrap > 0) steps.push({ id: "wrap", amount: Math.ceil(toWrap * 1e8) / 1e8 });
    steps.push({ id: "collateral-limit", amount: hbarIn }, { id: "collateral", amount: hbarIn });
  }
  if ((change.borrowUsd ?? 0) > 0) {
    if (!holdings.takesUsdc) steps.push({ id: "allow-usdc", amount: 0 });
    steps.push({ id: "borrow", amount: change.borrowUsd ?? 0 });
  }
  if (mode === "close") {
    const debt = position?.debtUsd ?? 0;
    // The limit covers the debt plus a minute of interest and a cent, since repaying by shares takes it to the second.
    if (debt > 0)
      steps.push({ id: "repay-limit", amount: debt * 1.001 + 0.01 }, { id: "repay", amount: debt });
  } else if ((change.repayUsd ?? 0) > 0) {
    steps.push(
      { id: "repay-limit", amount: change.repayUsd ?? 0 },
      { id: "repay", amount: change.repayUsd ?? 0 },
    );
  }
  const hbarOut = change.hbarOut ?? 0;
  if (hbarOut > 0) {
    steps.push(
      { id: "withdraw", amount: hbarOut },
      { id: "unwrap-limit", amount: hbarOut },
      { id: "unwrap", amount: hbarOut },
    );
  }
  return steps;
}

/** A sample position for the empty card: what the owner's free HBAR (or 500) would borrow at health 1.5. */
export function exampleOf(freeHbar: number | null, usdPerHbar: number, lltv: number) {
  const hbar = freeHbar && freeHbar >= 10 ? Math.floor(freeHbar) : 500;
  return { hbar, usd: cents(maxBorrowUsd(hbar, usdPerHbar, lltv) / BORROW_RULES.calmAt) };
}
