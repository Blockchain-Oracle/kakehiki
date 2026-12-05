import { agentFaceDataUri, HOUSE_AGENT_NAME } from "@kakehiki/core/faces";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { MARKETS } from "@/copy/web";
import { MarketsBoard, MarketsSkeleton } from "@/markets/markets-board";
import { type Board, readBoard } from "@/server/market";
import { NETWORK_COOKIE, parseNetwork } from "@/settings/device";

export const metadata: Metadata = {
  title: `${MARKETS.title} · Kakehiki`,
  description:
    "BTC, ETH and HBAR up or down in 5 and 15 minute rounds, priced by an oracle-backed house on Hedera.",
};

/** Markets (Home): drawn from the server's board for the visitor's network, then live on the stream. */
export default function MarketsPage() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<MarketsSkeleton />}>
        <MarketsLoader />
      </Suspense>
    </main>
  );
}

async function MarketsLoader() {
  const jar = await cookies();
  const net = parseNetwork(jar.get(NETWORK_COOKIE)?.value);
  // The board is this second's: it reads the clock, so it waits for the request.
  await connection();
  let board: Board | null = null;
  try {
    board = await readBoard(net);
  } catch (error) {
    // The page still draws: the board reads itself again in the browser and says so if it can't.
    console.error("board read failed", error);
  }
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <MarketsBoard initial={board} houseFace={agentFaceDataUri(HOUSE_AGENT_NAME)} />
    </ClockZoneProvider>
  );
}
