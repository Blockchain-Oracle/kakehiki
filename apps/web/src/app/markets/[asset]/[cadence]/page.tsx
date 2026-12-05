import { agentFaceDataUri, HOUSE_AGENT_NAME } from "@kakehiki/core/faces";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { MARKETS, SERIES } from "@/copy/web";
import { ASSET_SLUG, parseSeries, SERIES as SERIES_LIST } from "@/markets/model";
import { SeriesBoard, SeriesSkeleton } from "@/markets/series-board";
import type { SeriesExtra } from "@/markets/series-history";
import { type Board, readBoard, readPast, readSeriesCalls } from "@/server/market";
import { NETWORK_COOKIE, parseNetwork } from "@/settings/device";

type Params = Promise<{ asset: string; cadence: string }>;

/** Six series, known ahead: their shells prerender, and anything else is a 404. */
export function generateStaticParams() {
  return SERIES_LIST.map(({ asset, cadence }) => ({ asset: ASSET_SLUG[asset], cadence }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { asset, cadence } = await params;
  const series = parseSeries(asset, cadence);
  if (!series) return { title: `${SERIES.notFound} · Kakehiki` };
  const title = SERIES.title(series.asset, MARKETS.cadence[series.cadence]);
  return {
    title: `${title} · Kakehiki`,
    description: `Call ${series.asset} up or down over ${MARKETS.cadence[series.cadence]}, priced by an oracle-backed house on Hedera; every result has its proof.`,
  };
}

/** A series (BTC · 5 min): the live round, the ticket, and its past rounds with their proofs. */
export default function SeriesPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-28 sm:px-6 md:pb-24 lg:pt-8">
      <Suspense fallback={<SeriesSkeleton />}>
        <SeriesLoader params={params} />
      </Suspense>
    </main>
  );
}

async function SeriesLoader({ params }: { params: Params }) {
  const { asset, cadence } = await params;
  const series = parseSeries(asset, cadence);
  if (!series) notFound();
  const jar = await cookies();
  const net = parseNetwork(jar.get(NETWORK_COOKIE)?.value);
  // This second's board and the rounds before it: they read the clock, so they wait for the request.
  await connection();
  const readAtMs = Date.now();
  let board: Board | null = null;
  let extra: SeriesExtra | null = null;
  const [b, past, calls] = await Promise.allSettled([
    readBoard(net, readAtMs),
    readPast(net, series.asset, series.cadence, readAtMs),
    readSeriesCalls(net, series.asset, series.cadence),
  ]);
  if (b.status === "fulfilled") board = b.value;
  else console.error("board read failed", b.reason);
  if (past.status === "fulfilled" && calls.status === "fulfilled") {
    extra = { past: past.value, calls: calls.value, readAtMs };
  } else {
    // The page still draws; the history reads itself again in the browser and says so if it can't.
    console.error("series history read failed", past.status === "rejected" ? past.reason : calls);
  }
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <SeriesBoard
        asset={series.asset}
        cadence={series.cadence}
        initial={board}
        extra={extra}
        houseFace={agentFaceDataUri(HOUSE_AGENT_NAME)}
      />
    </ClockZoneProvider>
  );
}
