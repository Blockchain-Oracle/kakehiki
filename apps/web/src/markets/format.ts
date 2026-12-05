const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const CLOCK_S = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** "12:05", or "12:05:31" with seconds: a round's times on the viewer's clock. */
export function formatClock(ms: number, seconds = false): string {
  return (seconds ? CLOCK_S : CLOCK).format(ms);
}

/** "12:05–12:10". */
export function formatWindow(startMs: number, endMs: number): string {
  return `${formatClock(startMs)}–${formatClock(endMs)}`;
}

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
