import type { Metadata } from "next";
import { PLACES_AHEAD } from "@/copy/web";
import { PlaceAhead } from "@/shell/place-ahead";

const copy = PLACES_AHEAD.treasury;

export const metadata: Metadata = { title: `${copy.title} · Kakehiki`, description: copy.line };

export default function TreasuryPage() {
  return <PlaceAhead copy={copy} />;
}
