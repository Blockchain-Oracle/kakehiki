import { type Check, HOUSE_RULES } from "@kakehiki/core";

/** Our testnet pool as the House sees it (A10). Prices are dollars per HBAR. */
export interface PoolView {
  poolUsd: number;
  oracleUsd: number;
  oracleAgeMs: number;
  /** The House's position: its range in dollars and its liquidity. */
  range: { lowUsd: number; highUsd: number; liquidity: bigint } | null;
}

export type PoolIntent =
  | { kind: "move_range"; why: string; checks: Check[] }
  | { kind: "trade"; driftBps: number; why: string; checks: Check[] };

const bps = (a: number, b: number) => Math.round(((a - b) / b) * 10_000);
const usd = (v: number) => `$${v.toFixed(6)}`;

/**
 * Nobody else arbitrages our pool, so the House keeps it at the oracle: it moves its position first when the oracle
 * nears an edge of the range (a trade there would find little liquidity), then trades the pool back when it has
 * drifted. Waits on a stale oracle.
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
  return {
    kind: "trade",
    driftBps: drift,
    why: `The pool prices HBAR at ${usd(view.poolUsd)}, ${(Math.abs(drift) / 100).toFixed(2)}% ${drift > 0 ? "over" : "under"} the oracle's ${usd(view.oracleUsd)}: trading it back`,
    checks: [
      freshness,
      {
        name: "pool against the oracle",
        limit: `< ${rules.driftBps / 100}%`,
        value: `${(drift / 100).toFixed(2)}%`,
        pass: false,
      },
    ],
  };
}
