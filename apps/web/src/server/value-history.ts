import { type EntityId, HBAR_DECIMALS, NETWORK_CONFIG, type Network } from "@kakehiki/core";
import { USDC_DECIMALS } from "@/format";
import { holdingsUsd, type ValuePoint, type ValueRange } from "@/wallet/value";

/**
 * An account's value over time, read from the mirror node: its HBAR, USDC and WHBAR at the balance snapshot before
 * each point, priced at the network's own exchange rate for that hour (the rate the live total uses), so the chart
 * and the total agree. A point well in the past never changes, so it is kept; the page adds "now" from its own read.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** How far back each range reaches ("All": to the account's creation). */
const SPAN: Record<ValueRange, number> = { "1D": DAY, "1W": 7 * DAY, All: Number.POSITIVE_INFINITY };
/** A range is read at about this many moments, an hour apart at least: hourly for a day, six-hourly for a week. */
const POINTS = 30;
/** Balance snapshots run every ~15 minutes: a point older than this has its snapshot and is final. */
const FINAL_MS = 30 * 60_000;
/** Mirror reads in flight at once for one history. */
const PARALLEL = 6;
/** Points and rates kept in memory before the oldest are dropped. */
const KEEP = 20_000;

const points = new Map<string, number | null>();
const rates = new Map<string, number>();
const created = new Map<string, number | null>();

function keep<V>(map: Map<string, V>, key: string, value: V): V {
  if (map.size >= KEEP) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
  return value;
}

class MirrorError extends Error {}

async function mirror<T>(net: Network, path: string): Promise<T | null> {
  const response = await fetch(`${NETWORK_CONFIG[net].mirrorUrl}/api/v1${path}`, {
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new MirrorError(`Mirror node ${path}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** A mirror timestamp (`seconds.nanos`) for a moment in ms. */
const stamp = (ms: number) => `${Math.floor(ms / 1000)}.000000000`;

/** When the account was made, in ms; null when there is no such account. */
async function createdAt(net: Network, account: EntityId): Promise<number | null> {
  const key = `${net}|${account}`;
  const known = created.get(key);
  if (known !== undefined) return known;
  const json = await mirror<{ created_timestamp: string | null }>(
    net,
    `/accounts/${account}?transactions=false`,
  );
  const ms = json?.created_timestamp ? Math.floor(Number(json.created_timestamp) * 1000) : null;
  return keep(created, key, ms);
}

/** HBAR in dollars at a moment: the exchange rate in force then (it changes on the hour). */
async function hbarUsdAt(net: Network, ms: number): Promise<number> {
  const hour = Math.floor(ms / HOUR) * HOUR;
  const key = `${net}|${hour}`;
  const known = rates.get(key);
  if (known !== undefined) return known;
  const json = await mirror<{ current_rate: { cent_equivalent: number; hbar_equivalent: number } }>(
    net,
    `/network/exchangerate?timestamp=${stamp(ms)}`,
  );
  if (!json) throw new MirrorError("Mirror node has no exchange rate");
  const usd = json.current_rate.cent_equivalent / json.current_rate.hbar_equivalent / 100;
  return hour + HOUR < Date.now() ? keep(rates, key, usd) : usd;
}

interface BalancesJson {
  balances: { balance: number; tokens: { token_id: string; balance: number }[] }[];
}

/** The account's value at a moment, in dollars; null when it didn't exist yet. */
async function valueAt(net: Network, account: EntityId, ms: number): Promise<number | null> {
  const key = `${net}|${account}|${ms}`;
  const known = points.get(key);
  if (known !== undefined) return known;
  const [json, hbarUsd] = await Promise.all([
    mirror<BalancesJson>(net, `/balances?account.id=${account}&timestamp=lte:${stamp(ms)}`),
    hbarUsdAt(net, ms),
  ]);
  const row = json?.balances[0];
  const token = (id: EntityId) => row?.tokens.find((t) => t.token_id === id)?.balance ?? 0;
  const usd = row
    ? holdingsUsd(
        {
          hbar: row.balance / 10 ** HBAR_DECIMALS,
          usdc: token(NETWORK_CONFIG[net].usdc) / 10 ** USDC_DECIMALS,
          whbar: token(NETWORK_CONFIG[net].whbar) / 10 ** HBAR_DECIMALS,
        },
        hbarUsd,
      )
    : null;
  return Date.now() - ms > FINAL_MS ? keep(points, key, usd) : usd;
}

/**
 * The moments a range is read at, oldest first: about `POINTS` of them from the range's start (or the account's
 * creation, when it is younger) to now, on whole hours so the same moments recur between visits and stay cached.
 */
function moments(range: ValueRange, nowMs: number, bornMs: number): number[] {
  const start = Math.max(nowMs - SPAN[range], bornMs);
  const step = Math.max(HOUR, Math.ceil((nowMs - start) / POINTS / HOUR) * HOUR);
  const out: number[] = [];
  for (let ms = Math.ceil(start / step) * step; ms < nowMs; ms += step) out.push(ms);
  return out;
}

/** Run `work` over `items`, a few at a time, keeping their order. */
async function inTurn<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await work(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, lane));
  return out;
}

/**
 * The account's value across a range, oldest first, from its first moment on the network. `startMs` is where the
 * range begins (the account's creation when it is younger than the range), for the change the page shows.
 */
export async function valueHistory(
  net: Network,
  account: EntityId,
  range: ValueRange,
  nowMs = Date.now(),
): Promise<{ points: ValuePoint[]; bornMs: number | null }> {
  const bornMs = await createdAt(net, account);
  if (bornMs === null) return { points: [], bornMs: null };
  const at = moments(range, nowMs, bornMs);
  const values = await inTurn(at, (ms) => valueAt(net, account, ms));
  const out: ValuePoint[] = [];
  at.forEach((ms, i) => {
    const usd = values[i];
    if (usd !== null && usd !== undefined) out.push({ ms, usd });
  });
  return { points: out, bornMs };
}
