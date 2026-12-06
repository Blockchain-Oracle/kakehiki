import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PITCH } from "@/copy/pitch";
import { PitchDeck } from "@/pitch/pitch-deck";
import { readDemo } from "@/server/demo";

export const metadata: Metadata = {
  title: `${PITCH.metaTitle} · Kakehiki`,
  description: PITCH.metaDescription,
};

/** /pitch: the deck for judges. Its live slide reads Testnet's totals at request time, the same counts /demo shows. */
export default function PitchRoute() {
  return (
    <main className="w-full">
      <Suspense fallback={<PitchDeck totals={null} />}>
        <PitchLoader />
      </Suspense>
    </main>
  );
}

async function PitchLoader() {
  await connection();
  const demo = await readDemo("testnet").catch((error: unknown) => {
    console.error("pitch totals read failed", error);
    return null;
  });
  const totals = demo
    ? Object.fromEntries(demo.sections.map((s) => [s.id, s.failed ? null : s.total]))
    : null;
  return <PitchDeck totals={totals} />;
}
