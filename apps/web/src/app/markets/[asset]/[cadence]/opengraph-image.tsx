import { connection } from "next/server";
import { parseSeries } from "@/markets/model";
import { LandingCard, SeriesCard } from "@/og/cards";
import { render, within } from "@/og/frame";
import { roundsList } from "@/server/api-v1";
import { parseNetwork } from "@/settings/device";

export const alt = "The live round, its price to beat, and the next round's Up and Down prices";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** A series' share card: its live round and the next round's prices, read the way the ticket reads them. */
export default async function Image({ params }: { params: Promise<{ asset: string; cadence: string }> }) {
  await connection();
  const { asset, cadence } = await params;
  const series = parseSeries(asset, cadence);
  const list = series ? await within(2500, () => roundsList(parseNetwork(undefined))) : null;
  const view = list?.series.find((s) => s.asset === series?.asset && s.cadence === series?.cadence);
  return render(view ? <SeriesCard view={view} /> : <LandingCard series={null} />);
}
