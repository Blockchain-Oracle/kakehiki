/**
 * Writes the grid that packages/contracts/test/QuoteMath.t.sol checks: for each input, what quote.ts prices,
 * in WAD strings (1e18 = 1.0). Run: pnpm --filter @kakehiki/core fixtures
 * The inputs span the live lane: spot within ±2% of the strike, σ from 30% to 300%, τ from 60 s to 15 min, on a
 * BTC-like price with a fine step and an HBAR-like price whose $0.00001 step makes ties matter (spike.md #17).
 * Inputs are whole nano-units, so Solidity and this script start from the same numbers.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MARKET } from "../src/market";
import { fairUp, lagSpread } from "../src/quote";

const OUT = fileURLToPath(new URL("../../contracts/test/fixtures/quote-grid.json", import.meta.url));
const NANO = 1e9;
/** Strike and half step in nano-units: BTC ≈ $51,385.76 with a $0.0025 step; HBAR ≈ $0.0466 with $0.00001. */
const INSTRUMENTS = [
  { strikeNano: 51_385_760_000_000n, halfStepNano: 1_250_000n },
  { strikeNano: 46_600_000n, halfStepNano: 5_000n },
] as const;
const MONEYNESS_BPS = [-200, -50, -10, -2, 0, 1, 5, 25, 100, 200];
const SIGMAS = [0.3, 0.5, 1, 3];
const TAUS_S = [60, 120, 295, 600, 895];
const { lagS: LAG_S, baseSpread: BASE_SPREAD } = MARKET;

const wadFromNano = (nano: bigint): string => (nano === 0n ? "0" : `${nano}000000000`);
const wad = (x: number): string => wadFromNano(BigInt(Math.round(x * NANO)));

const cases = [];
for (const { strikeNano, halfStepNano } of INSTRUMENTS) {
  const strike = Number(strikeNano) / NANO;
  const halfStep = Number(halfStepNano) / NANO;
  for (const bps of MONEYNESS_BPS) {
    const spotNano = (strikeNano * BigInt(10_000 + bps)) / 10_000n;
    const spot = Number(spotNano) / NANO;
    for (const sigma of SIGMAS) {
      for (const tau of TAUS_S) {
        const { fair, d } = fairUp(spot, strike, halfStep, sigma, tau);
        cases.push({
          spot: wadFromNano(spotNano),
          strike: wadFromNano(strikeNano),
          halfStep: wadFromNano(halfStepNano),
          sigma: wad(sigma),
          tau,
          fair: wad(fair),
          spread: wad(lagSpread(d, BASE_SPREAD, LAG_S, tau)),
        });
      }
    }
  }
}
writeFileSync(
  OUT,
  `${JSON.stringify({ lagSeconds: LAG_S, baseSpread: wad(BASE_SPREAD), cases }, null, 1)}\n`,
);
console.log(`${cases.length} cases → ${OUT}`);
