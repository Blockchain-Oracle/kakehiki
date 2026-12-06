import { ASSETS, bookKey, CADENCES, type Cadence } from "@kakehiki/core";
import { windowsAt } from "@/markets/model";
import { APP_URL, badRequest, json, preflight, readLimit } from "@/server/api-v1";
import { liveHub } from "@/server/live-hub";
import { netParam, query } from "../_shared";

const USDC = 1e6;
const dollars = (units: string | undefined) => (units === undefined ? null : Number(units) / USDC);

/** house.state: the vault's value, its limits in dollars and as a share of value, and what it has at stake now. */
export async function GET(request: Request): Promise<Response> {
  const net = netParam.safeParse(query(request).network);
  if (!net.success) return badRequest(net.error.issues);
  const limited = readLimit(request, net.data);
  if (limited) return limited;
  const status = (await liveHub().status(net.data))?.status ?? null;
  const v = status?.vault ?? null;
  const nowMs = Date.now();
  const nav = dollars(v?.nav);
  const pct = (units: string | undefined) => {
    const d = dollars(units);
    return d === null || !nav ? null : Math.round((d / nav) * 10_000) / 100;
  };
  const exposure = ASSETS.flatMap((asset) =>
    (Object.keys(CADENCES) as Cadence[]).flatMap((cadence) => {
      const w = windowsAt(cadence, nowMs);
      return (["live", "next"] as const).map((lane) => {
        const b = status?.books[bookKey(asset, cadence, w[lane].startMs)];
        return {
          asset,
          cadence,
          lane,
          startMs: w[lane].startMs,
          upPayoutUsd: dollars(b?.payUp) ?? 0,
          downPayoutUsd: dollars(b?.payDown) ?? 0,
          stakesUsd: dollars(b?.stakesIn) ?? 0,
          calls: b?.count ?? 0,
        };
      });
    }),
  );
  return json({
    ok: true,
    network: net.data,
    page: `${APP_URL}/house`,
    readAtMs: v?.readAtMs ?? null,
    navUsd: nav,
    cashUsd: dollars(v?.cash),
    openRiskUsd: dollars(v?.openRisk),
    limits: v && {
      minStakeUsd: dollars(v.limits.minStake),
      perTradeUsd: dollars(v.limits.perTrade),
      perTradePct: pct(v.limits.perTrade),
      perPositionUsd: dollars(v.limits.perPosition),
      perSideUsd: dollars(v.limits.perSide),
      perSidePct: pct(v.limits.perSide),
      openRiskCapUsd: dollars(v.limits.openRiskCap),
      openRiskCapPct: pct(v.limits.openRiskCap),
    },
    paused: v ? v.paused || v.breakers.drawdown24h || v.breakers.underPrincipalFloor : null,
    holding: v?.houseHold ?? null,
    breakers: v?.breakers ?? null,
    exposure: exposure.filter((e) => e.calls > 0 || e.upPayoutUsd > 0 || e.downPayoutUsd > 0),
  });
}

export const OPTIONS = preflight;
