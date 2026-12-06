import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { DEMO } from "@/copy/demo";
import { DemoPage, DemoSkeleton } from "@/demo/demo-page";
import { readDemo } from "@/server/demo";
import { NETWORK_COOKIE, parseNetwork } from "@/settings/device";

export const metadata: Metadata = {
  title: `${DEMO.metaTitle} · Kakehiki`,
  description: DEMO.metaDescription,
};

/** /demo: every feature with its newest real transactions on the visitor's network, read at request time. */
export default function DemoRoute() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-10">
      <Suspense fallback={<DemoSkeleton />}>
        <DemoLoader />
      </Suspense>
    </main>
  );
}

async function DemoLoader() {
  const jar = await cookies();
  const net = parseNetwork(jar.get(NETWORK_COOKIE)?.value);
  // The newest transactions are this second's: never prerendered.
  await connection();
  const sections = await readDemo(net);
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <DemoPage net={net} sections={sections} nowMs={Date.now()} />
    </ClockZoneProvider>
  );
}
