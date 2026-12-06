// A round's times are formatted through a `Clock` (`@/clock/clock`): `clock.clock(ms)`, `clock.window(start, end)`.

/** Decimals a price needs to show its moves: cents for BTC and ETH, five places for HBAR. */
export function priceDecimals(value: number): number {
  const a = Math.abs(value);
  if (a >= 100) return 2;
  if (a >= 1) return 4;
  return 5;
}

/** "$43,170.04" · "$0.04504". */
export function formatPrice(value: number): string {
  const d = priceDecimals(value);
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

/** "+$12.40" · "−$3.10", in the reference price's own precision. */
export function formatSigned(delta: number, reference = delta): string {
  const d = priceDecimals(reference);
  const body = Math.abs(delta).toLocaleString("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
  return `${delta < 0 ? "−" : "+"}$${body}`;
}

/** "+0.12%". */
export function formatPercent(fraction: number): string {
  const v = fraction * 100;
  return `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}%`;
}

/** "61¢" for a share price of 0.61, rounded up: the house never charges more than it shows. */
export function formatCents(price: number): string {
  return `${Math.ceil(price * 100 - 1e-9)}¢`;
}

/** "1.64×", cut down: a payout is never shown higher than it is. */
export function formatPays(multiple: number): string {
  return `${(Math.floor(multiple * 100) / 100).toFixed(2)}×`;
}

/** "3:12" for a countdown, "1:02:05" past an hour. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

/** "now", "12 s ago", "3 min ago", "2 h ago", "3 d ago". */
/** A live price older than this shows its age, and nothing beside it says "live": the stream sends one a second. */
export const PRICE_FRESH_MS = 10_000;

/** "12 s ago" once a live price is older than {@link PRICE_FRESH_MS}; null while it's fresh or unknown. */
export function priceAge(spotMs: number | null, nowMs: number): string | null {
  return spotMs !== null && nowMs - spotMs > PRICE_FRESH_MS ? formatAgo(spotMs, nowMs) : null;
}

export function formatAgo(ms: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - ms) / 1000));
  if (s < 5) return "now";
  if (s < 60) return `${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

/** "$1.00" from USDC base units (six decimals). */
export function formatUsdc(base: string | bigint): string {
  const n = Number(base) / 1e6;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
