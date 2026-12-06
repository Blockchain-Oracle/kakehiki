import type { Metadata } from "next";
import { PLACES_AHEAD } from "@/copy/web";
import { PlaceAhead } from "@/shell/place-ahead";

const copy = PLACES_AHEAD.borrow;

export const metadata: Metadata = { title: `${copy.title} · Kakehiki`, description: copy.line };

export default function BorrowPage() {
  return <PlaceAhead copy={copy} />;
}
