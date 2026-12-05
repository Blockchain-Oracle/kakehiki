import type { Metadata } from "next";
import { PLACES_AHEAD } from "@/copy/web";
import { PlaceAhead } from "@/shell/place-ahead";
import { TABS } from "@/shell/places";

const copy = PLACES_AHEAD.borrow;
const place = TABS.find((tab) => tab.href === "/borrow");

export const metadata: Metadata = { title: `${copy.title} · Kakehiki`, description: copy.promise };

export default function BorrowPage() {
  if (!place) throw new Error("No /borrow tab");
  return <PlaceAhead place={place} copy={copy} />;
}
