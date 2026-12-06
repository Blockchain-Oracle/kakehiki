import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { STATUS } from "@/copy/status";
import { readStatus } from "@/server/status";
import { NETWORK_COOKIE, parseNetwork } from "@/settings/device";
import { StatusPage, StatusSkeleton } from "@/status/status-page";

export const metadata: Metadata = { title: `${STATUS.title} · Kakehiki`, description: STATUS.description };

/** Status: every service's last sign of life on the visitor's network, read at request time and every 10 s after. */
export default function StatusRoute() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<StatusSkeleton />}>
        <StatusLoader />
      </Suspense>
    </main>
  );
}

async function StatusLoader() {
  const jar = await cookies();
  const net = parseNetwork(jar.get(NETWORK_COOKIE)?.value);
  // A status is this second's: never prerendered, never cached.
  await connection();
  const report = await readStatus(net);
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <StatusPage report={report} />
    </ClockZoneProvider>
  );
}
