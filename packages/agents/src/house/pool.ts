import { type Check, HOUSE_RULES } from "@kakehiki/core";

/** Our testnet pool as the House sees it (A10). Prices are dollars per HBAR. */
export interface PoolView {
  poolUsd: number;
  oracleUsd: number;
  oracleAgeMs: number;
  /** The House's position: its range in dollars and its liquidity. */
  range: { lowUsd: number; highUsd: number; liquidity: bigint } | null;
  /** What the House may sell into the pool: tinybars above the float it keeps for gas, and its USDC. */
  spare: { tinybars: bigint; usdc: bigint };
  /** What trading the pool back to the oracle would move, in dollars, within that spare. */
  tradeUsd: number;
  /** Whether Smart DCA or the order vault found the pool too far off to swap in the last `jobsWaitS` seconds. */
  jobsWaiting: boolean;
}

export type PoolIntent =
  | { kind: "move_range"; why: string; checks: Check[] }
  | { kind: "trade"; driftBps: number; why: string; checks: Check[] }
  /**
   * It can't pay for the trade, or the trade is too small to be worth its gas. The reason never carries a price or an
   * amount, so the same block is recorded once, not per look; the checks carry them.
   */
  | { kind: "blocked"; why: string; checks: Check[] };

const bps = (a: number, b: number) => Math.round(((a - b) / b) * 10_000);
const usd = (v: number) => `$${v.toFixed(6)}`;

/**
 * Nobody else arbitrages our pool, so the House keeps it at the oracle: it moves its position first when the oracle
 * nears an edge of the range (a trade there would find little liquidity), then trades the pool back when it has
 * drifted and the trade is worth its gas. Outside traders route swaps through the pool too, so a smaller gap is
 * traded back only while a job is waiting to swap. Waits on a stale oracle.
 */
export function decidePool(view: PoolView): PoolIntent | null {
  const rules = HOUSE_RULES.pool;
  if (view.oracleAgeMs > rules.oracleMaxAgeS * 1000) return null;
  const drift = bps(view.poolUsd, view.oracleUsd);
  const freshness: Check = {
    name: "oracle age",
    limit: `≤ ${rules.oracleMaxAgeS} s`,
    value: `${(view.oracleAgeMs / 1000).toFixed(1)} s`,
    pass: true,
  };

  if (view.range && view.range.liquidity > 0n) {
    const { lowUsd, highUsd } = view.range;
    const fromLow = bps(view.oracleUsd, lowUsd);
    const fromHigh = bps(highUsd, view.oracleUsd);
    const nearest = Math.min(fromLow, fromHigh);
    if (nearest < rules.edgeBps) {
      return {
        kind: "move_range",
        why:
          `HBAR ${usd(view.oracleUsd)} is ${nearest < 0 ? "outside" : `${(nearest / 100).toFixed(2)}% from the edge of`} ` +
          `the range ${usd(lowUsd)}–${usd(highUsd)}: moving it to ±${rules.rangeBps / 100}% around the oracle`,
        checks: [
          freshness,
          {
            name: "distance to the range's edge",
            limit: `≥ ${rules.edgeBps / 100}%`,
            value: `${(nearest / 100).toFixed(2)}%`,
            pass: false,
          },
        ],
      };
    }
  }
  if (Math.abs(drift) < rules.driftBps) return null;
  const drifted: Check = {
    name: "pool against the oracle",
    limit: `< ${rules.driftBps / 100}%`,
    value: `${(drift / 100).toFixed(2)}%`,
    pass: false,
  };
  // HBAR dear in the pool is traded back by selling HBAR into it; HBAR cheap, by selling USDC.
  const sellsHbar = drift > 0;
  const spare = sellsHbar ? view.spare.tinybars : view.spare.usdc;
  if (spare <= 0n) {
    return {
      kind: "blocked",
      why: sellsHbar
        ? `The pool prices HBAR over the oracle and trading it back means selling HBAR, but the House has none above the ${HOUSE_RULES.float.targetHbar} HBAR it keeps for gas: it leaves the pool as it is`
        : "The pool prices HBAR under the oracle and trading it back means selling USDC, but the House has none: it leaves the pool as it is",
      checks: [
        freshness,
        drifted,
        {
          name: sellsHbar ? "HBAR above the gas float" : "USDC",
          limit: "> 0",
          value: sellsHbar
            ? `${Number(view.spare.tinybars) / 1e8} HBAR`
            : `${Number(view.spare.usdc) / 1e6} USDC`,
          pass: false,
        },
      ],
    };
  }
  const sized: Check = {
    name: "trade size",
    limit: `≥ $${HOUSE_RULES.minTradeUsd.toFixed(2)}, or the pool ≥ ${rules.jobsGuardBps / 100}% off while a job waits to swap`,
    value: `$${view.tradeUsd.toFixed(2)}${view.jobsWaiting ? " · a job is waiting" : ""}`,
    pass:
      view.tradeUsd >= HOUSE_RULES.minTradeUsd || (view.jobsWaiting && Math.abs(drift) >= rules.jobsGuardBps),
  };
  if (!sized.pass) {
    return {
      kind: "blocked",
      why: "The pool is off the oracle, but by less than a trade's gas would cost: it leaves the pool until the gap is worth a trade or a job needs to swap",
      checks: [freshness, drifted, sized],
    };
  }
  return {
    kind: "trade",
    driftBps: drift,
    why: `The pool prices HBAR at ${usd(view.poolUsd)}, ${(Math.abs(drift) / 100).toFixed(2)}% ${drift > 0 ? "over" : "under"} the oracle's ${usd(view.oracleUsd)}: trading it back`,
    checks: [freshness, drifted, sized],
  };
}
