import { ASSETS, type Asset, bookKey, LEDGER_FIRST_DAY, type VaultStatus } from "@kakehiki/core";
import { formatUsd } from "@/format";
import type { Board } from "@/server/market";

/** The spans the capital line is read over. The browser and the server share this list, so it lives outside `server/`. */
export const NAV_RANGES = ["1D", "1W", "All"] as const;
export type NavRange = (typeof NAV_RANGES)[number];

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

const DAY_LABEL = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
/** "Sat 5 Dec" (UTC: the books close at midnight UTC). */
export const formatDay = (day: string) => DAY_LABEL.format(Date.parse(`${day}T12:00:00.000Z`));
