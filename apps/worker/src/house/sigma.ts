import { ASSETS, type Asset, HOUSE_RULES, type Network } from "@kakehiki/core";
import type { Db } from "@kakehiki/db";
import { sql } from "drizzle-orm";

const SECONDS_PER_YEAR = 31_536_000;

/**
 * σ per asset from the oracle's own prices: the last price in each ten-second bucket over the past hour, the
 * standard deviation of the log returns between adjacent buckets, annualised, in bps. The same measure set σ at
 * each deploy (PLAN to-do 218), so the House continues it rather than replacing it.
 */
export async function measureSigma(
  db: Db,
  network: Network,
  nowMs: number,
): Promise<Record<Asset, { sigmaBps: number | null; samples: number }>> {
  const { windowS, sampleS } = HOUSE_RULES.sigma;
  const bucketMs = sampleS * 1000;
  const rows = await db.execute<{ asset: Asset; n: string; sd: number | null }>(sql`
    with b as (
      select asset, observed_ms / ${bucketMs} as bucket,
             (array_agg(price::float8 / 10 ^ decimals order by observed_ms desc))[1] as p
      from prices
      where net = ${network} and observed_ms > ${nowMs - windowS * 1000}
      -- By position: repeating the bucket expression would bind a second parameter, which Postgres won't match.
      group by 1, 2
    ), r as (
      select asset, ln(p / lag(p) over w) as ret, bucket - lag(bucket) over w as gap
      from b window w as (partition by asset order by bucket)
    )
    select asset, count(*) as n, stddev_samp(ret) as sd from r where gap = 1 group by asset
  `);
  const annualise = Math.sqrt(SECONDS_PER_YEAR / sampleS) * 10_000;
  const found = new Map(rows.rows.map((r) => [r.asset, r]));
  return Object.fromEntries(
    ASSETS.map((asset) => {
      const row = found.get(asset);
      const sd = row?.sd === null || row?.sd === undefined ? null : Number(row.sd);
      return [
        asset,
        { sigmaBps: sd === null ? null : Math.round(sd * annualise), samples: Number(row?.n ?? 0) },
      ];
    }),
  ) as Record<Asset, { sigmaBps: number | null; samples: number }>;
}
