import { agentFaceDataUri, HOUSE_AGENT_NAME } from "@kakehiki/core/faces";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { HOUSE } from "@/copy/web";
import { HousePage, HouseSkeleton } from "@/house/house-page";
import { type HouseAnswer, readHouse } from "@/server/house";
import { type Board, readBoard } from "@/server/market";
import { NETWORK_COOKIE, parseNetwork } from "@/settings/device";

export const metadata: Metadata = { title: `${HOUSE.title} · Kakehiki`, description: HOUSE.description };

/** The House: drawn from the server's board and the House's first read for the visitor's network, then live. */
export default function HouseRoute() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<HouseSkeleton />}>
        <HouseLoader />
      </Suspense>
    </main>
  );
}

async function HouseLoader() {
  const jar = await cookies();
  const net = parseNetwork(jar.get(NETWORK_COOKIE)?.value);
  // The vault's numbers are this second's: they wait for the request.
  await connection();
  const [board, house] = await Promise.all([
    readBoard(net).catch((error: unknown): Board | null => {
      console.error("board read failed", error);
      return null;
    }),
    readHouse(net, "1D").catch((error: unknown): HouseAnswer | null => {
      // The page still draws: it reads the House again in the browser and says so if it can't.
      console.error("house read failed", error);
      return null;
    }),
  ]);
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <HousePage initialBoard={board} initialHouse={house} houseFace={agentFaceDataUri(HOUSE_AGENT_NAME)} />
    </ClockZoneProvider>
  );
}
