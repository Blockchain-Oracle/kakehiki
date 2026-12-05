import type { Metadata } from "next";
import { PLACES_AHEAD } from "@/copy/web";
import { PlaceAhead } from "@/shell/place-ahead";
import { TABS } from "@/shell/places";

const copy = PLACES_AHEAD.agents;
const place = TABS.find((tab) => tab.href === "/agents");

export const metadata: Metadata = { title: `${copy.title} · Kakehiki`, description: copy.promise };

export default function AgentsPage() {
  if (!place) throw new Error("No /agents tab");
  return <PlaceAhead place={place} copy={copy} />;
}
