import type { Metadata } from "next";
import { PITCH } from "@/copy/pitch";
import { Deck } from "@/pitch/deck";
import "@/pitch/deck.css";

export const metadata: Metadata = {
  title: `${PITCH.metaTitle} · Kakehiki`,
  description: PITCH.metaDescription,
};

/** /pitch: the deck for judges, one 1600 × 900 design over the app's own chrome. */
export default function PitchRoute() {
  return <Deck />;
}
