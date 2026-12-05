import { ASSETS, type Asset, bookKey, DAY_MS, LEDGER_FIRST_DAY, type VaultStatus } from "@kakehiki/core";
import type { Clock } from "@/clock/clock";
import { HOUSE } from "@/copy/web";
import { formatUsd } from "@/format";
import type { Board } from "@/server/market";

/** The spans the capital line is read over. The browser and the server share this list, so it lives outside `server/`. */
export const NAV_RANGES = ["1D", "1W", "All"] as const;
export type NavRange = (typeof NAV_RANGES)[number];

/** Each range's length; All has none. */
const RANGE_MS: Record<NavRange, number | null> = { "1D": DAY_MS, "1W": 7 * DAY_MS, All: null };
/** A line sampled this far inside its range still covers it (the hourly and six-hourly samples land on the hour). */
const RANGE_SLACK = 1 / 24;

/**
 * What a line over a range covers, in words: the range's own ("past 24 h") unless the line starts well inside it,
 * because the vault or the account is younger than the range; then where it really starts ("since 17:02", "since
 * Dec 4 23:54"), so a change is never said to be over more time than there was.
 */
export function overLabel(range: NavRange, firstMs: number | null, nowMs: number, clock: Clock): string {
  const span = RANGE_MS[range];
  if (firstMs === null) return HOUSE.over[range];
  // A range's own words while its line fills it; All has no span, so it always says where its line starts (our
  // index can start reading a vault later than it opened).
  if (span !== null && firstMs - (nowMs - span) <= span * RANGE_SLACK) return HOUSE.over[range];
  const sameDay = clock.monthDay(firstMs) === clock.monthDay(nowMs);
  return HOUSE.overSince(
    sameDay ? clock.clock(firstMs) : `${clock.monthDay(firstMs)} ${clock.clock(firstMs)}`,
    clock.zoneName,
  );
}

/** The House at a glance, in the words its status pill uses. */
export type HouseState = "taking" | "holding" | "paused" | "atLimit" | "notLive" | "unknown";

/**
 * Where the House stands for new calls, from the vault's flags in the order the market reads them (`stopOf`): the
 * guardian's pause and the vault's own breakers first, then the House agent's hold, then an unseeded vault; unknown
 * until the vault is read.
 */
export function houseState(live: boolean, vault: VaultStatus | null): HouseState {
  if (!live) return "notLive";
  if (!vault) return "unknown";
  if (vault.paused || vault.breakers.drawdown24h || vault.breakers.underPrincipalFloor) return "paused";
  if (vault.houseHold) return "holding";
  if (vault.breakers.unseeded) return "atLimit";
  return "taking";
}

const USDC = 1e6;
export const dollars = (base: string | bigint) => Number(base) / USDC;

/**
 * Whole units for parts that must add up to their total as shown (largest remainder): each part is cut to a whole
 * unit, then the units the cutting lost go one each to the parts that lost most, until they reach `total`. Every part
 * stays within one unit of its exact value. `exact` are non-negative amounts in the unit (cents, hundredths).
 */
export function shareOut(exact: readonly number[], total: number): number[] {
  const whole = exact.map((x) => Math.floor(x + 1e-9));
  let left = total - whole.reduce((n, w) => n + w, 0);
  const byLoss = exact.map((x, i) => ({ i, loss: x - (whole[i] ?? 0) })).sort((a, b) => b.loss - a.loss);
  for (const { i } of byLoss) {
    if (left <= 0) break;
    whole[i] = (whole[i] ?? 0) + 1;
    left -= 1;
  }
  return whole;
}

/** "+$0.30" · "−$0.27" · "$0.00". */
export function formatSignedUsd(value: number): string {
  if (Math.abs(value) < 0.005) return formatUsd(0);
  return `${value < 0 ? "−" : "+"}${formatUsd(Math.abs(value))}`;
}

/** The colour of a signed amount: green over a cent's half, red under it, plain for what shows as $0.00. */
export function signedTone(value: number): string {
  return value >= 0.005 ? "text-up" : value <= -0.005 ? "text-down" : "text-neutral1";
}

/** "2.00%" of capital. */
export function shareOf(part: number, whole: number): string {
  return whole > 0 ? `${((part / whole) * 100).toFixed(2)}%` : "–";
}

export interface ExposureRow {
  asset: Asset;
  /** What the House would pay beyond the stakes it holds if Up (or Down) wins, in dollars. */
  up: number;
  down: number;
  calls: number;
}

/**
 * What each asset's live and next rounds would cost the House if each side won: per round, as the book weighs a side
 * (`RoundBook._skew`), the payouts on that side and its waiting requests, plus what it already paid out, less the cash
 * the round took in, never below zero. Summed over both lengths.
 */
export function exposureByAsset(board: Board): ExposureRow[] {
  const books = board.status?.books ?? {};
  return ASSETS.map((asset) => {
    let up = 0;
    let down = 0;
    let calls = 0;
    for (const series of board.series.filter((s) => s.asset === asset)) {
      for (const round of [series.live, series.next]) {
        const book = books[bookKey(asset, series.cadence, round.startMs)];
        if (!book) continue;
        const paid = dollars(book.paidOut);
        const cashIn = dollars(book.stakesIn);
        up += Math.max(dollars(book.payUp) + dollars(book.pendUp) + paid - cashIn, 0);
        down += Math.max(dollars(book.payDown) + dollars(book.pendDown) + paid - cashIn, 0);
        calls += book.count;
      }
    }
    return { asset, up, down, calls };
  });
}

export interface LimitRow {
  key: "perTrade" | "perSide" | "openRisk" | "minStake";
  usd: number;
  /** The cap as a share of capital, or null for a fixed amount. */
  share: string | null;
}

/** The vault's caps as the page lists them: each in dollars with its share of capital. */
export function limitRows(vault: VaultStatus): LimitRow[] {
  const nav = dollars(vault.nav);
  const row = (key: LimitRow["key"], base: string): LimitRow => ({
    key,
    usd: dollars(base),
    share: shareOf(dollars(base), nav),
  });
  return [
    row("perTrade", vault.limits.perTrade),
    row("perSide", vault.limits.perSide),
    row("openRisk", vault.limits.openRiskCap),
    { key: "minStake", usd: dollars(vault.limits.minStake), share: null },
  ];
}

/** A UTC day as `2026-12-05`, and the days either side of it. */
export const utcDayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const shiftDay = (day: string, by: number) =>
  utcDayOf(Date.parse(`${day}T00:00:00.000Z`) + by * 86_400_000);

/** The first day the House kept books on any network. */
export const FIRST_BOOKS_DAY = LEDGER_FIRST_DAY;
