import type { Metadata } from "next";
import { PLACES_AHEAD } from "@/copy/web";
import { PlaceAhead } from "@/shell/place-ahead";
import { TABS } from "@/shell/places";

const copy = PLACES_AHEAD.treasury;
const place = TABS.find((tab) => tab.href === "/treasury");

export const metadata: Metadata = { title: `${copy.title} · Kakehiki`, description: copy.promise };

export default function TreasuryPage() {
  if (!place) throw new Error("No /treasury tab");
  return <PlaceAhead place={place} copy={copy} />;
}
