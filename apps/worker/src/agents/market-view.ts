import type { AssetView, SeriesView } from "@kakehiki/agents";
import {
  ASSETS,
  type Asset,
  CADENCES,
  MARKET,
  type MarketStatusData,
  type Network,
  roundBookAbi,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { publicClient } from "@kakehiki/hedera";
import { and, desc, eq, gte } from "drizzle-orm";
import type { Hex } from "viem";
import type { Market } from "../market";

const QUOTE_TTL_MS = 5_000;
const WAD = 1e18;

/**
 * The market as agents read it, shared by every agent on a network: the oracle's prices and their recent moves (from
 * the poller's rows), the vault's limits and holds (from the status row), and each series' next-round price from the
 * book itself (`quoteNext`), cached for a few seconds.
 */
export class MarketView {
  private quotes = new Map<string, { at: number; up: number; down: number; startS: number }>();

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly market: Market,
  ) {}

  async status(): Promise<MarketStatusData | null> {
    const [row] = await this.db
      .select()
      .from(schema.marketStatus)
      .where(eq(schema.marketStatus.net, this.network));
    return (row?.data as unknown as MarketStatusData | undefined) ?? null;
  }

  async assets(nowMs: number, which: readonly Asset[]): Promise<AssetView[]> {
    const out: AssetView[] = [];
    for (const asset of which) {
      const rows = await this.db
        .select({ ms: schema.prices.observedMs, price: schema.prices.price, dec: schema.prices.decimals })
        .from(schema.prices)
        .where(
          and(
            eq(schema.prices.net, this.network),
            eq(schema.prices.asset, asset),
            gte(schema.prices.observedMs, nowMs - 61 * 60_000),
          ),
        )
        .orderBy(desc(schema.prices.observedMs));
      const latest = rows[0];
      if (!latest) continue;
      const value = (r: { price: bigint; dec: number }) => Number(r.price) / 10 ** r.dec;
      const price = value(latest);
      const at = (minutes: number) => {
        const target = latest.ms - minutes * 60_000;
        const row = rows.find((r) => r.ms <= target) ?? rows.at(-1);
        return row ? value(row) : price;
      };
      const bps = (then: number) => Math.round(((price - then) / then) * 10_000);
      out.push({
        asset,
        price,
        ms: latest.ms,
        move5mBps: bps(at(5)),
        move15mBps: bps(at(15)),
        move60mBps: bps(at(60)),
      });
    }
    return out;
  }

  /** The next round of each series the agent may call, priced now. */
  async series(
    nowMs: number,
    assets: readonly Asset[],
    cadences: readonly ("5m" | "15m")[],
  ): Promise<Omit<SeriesView, "calledAlready">[]> {
    const nowS = Math.floor(nowMs / 1000);
    const out: Omit<SeriesView, "calledAlready">[] = [];
    for (const asset of assets)
      for (const cadence of cadences) {
        const seconds = CADENCES[cadence];
        const startS = (Math.floor(nowS / seconds) + 1) * seconds;
        const key = `${asset}:${cadence}:${startS}`;
        let q = this.quotes.get(key);
        if (!q || nowMs - q.at > QUOTE_TTL_MS) {
          const read = (up: boolean) =>
            publicClient(this.network).readContract({
              address: this.market.contracts.RoundBook.address as Hex,
              abi: roundBookAbi,
              functionName: "quoteNext",
              args: [ASSETS.indexOf(asset), BigInt(seconds), up],
            }) as Promise<bigint>;
          try {
            const [up, down] = await Promise.all([read(true), read(false)]);
            q = { at: nowMs, up: Number(up) / WAD, down: Number(down) / WAD, startS };
            this.quotes.set(key, q);
          } catch {
            continue; // a paused series, or the relay down: not offered this time
          }
        }
        out.push({
          asset,
          cadence,
          startS,
          closesS: startS - MARKET.nextLaneCloseBeforeStartS,
          up: q.up,
          down: q.down,
        });
      }
    if (this.quotes.size > 200) this.quotes.clear();
    return out;
  }
}
