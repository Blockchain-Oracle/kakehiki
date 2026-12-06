import { connection } from "next/server";
import { BRAND } from "@/copy/brand";
import { LandingCard } from "@/og/cards";
import { render, within } from "@/og/frame";
import { roundsList } from "@/server/api-v1";
import { parseNetwork } from "@/settings/device";

export const alt = BRAND.headline;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Every page's share card unless its own segment draws one: the headline and the live prices. */
export default async function Image() {
  await connection();
  const list = await within(2500, () => roundsList(parseNetwork(undefined)));
  return render(<LandingCard series={list?.series ?? null} />);
}
