"use client";

import { useClock } from "@/clock/use-clock";
import { LANDING } from "@/copy/landing";
import { useHydrated } from "@/kit/use-hydrated";
import { useNow } from "@/live/clock";
import { useLive } from "@/live/stream";
import { faces } from "@/markets/chart-faces";
import { HeroCard, HeroSkeleton } from "@/markets/hero-card";
import { busiest, freshStatus, seriesNow } from "@/markets/series-now";
import { blocked } from "@/markets/stop-copy";
import { useBoard } from "@/markets/use-board";
import type { Board } from "@/server/market";
import { useDeviceSettings } from "@/settings/store";
import { useTestOffer } from "@/wallet/test-offer";

/** The stake the landing's Up and Down open the ticket with: two clicks from here to a call ready to review. */
const LANDING_STAKE = 1;

/**
 * The landing's live round: the busiest series as the Markets page draws it, from the same board, stream and quote,
 * so the two never disagree. Its Up and Down open that series with the side chosen and $1 in.
 */
export function LiveCard({ initial }: { initial: Board | null }) {
  const clock = useClock();
  const hydrated = useHydrated();
  const settings = useDeviceSettings();
  const net = hydrated ? settings.network : (initial?.net ?? settings.network);
  const { board } = useBoard(net, initial);
  const view = useLive(net);
  const nowMs = useNow(board?.nowMs ?? initial?.nowMs ?? 0);
  const testOffer = useTestOffer(net === "testnet");

  if (!board) return <HeroSkeleton />;
  const status = freshStatus(board, view);
  const hero = busiest(board.series.map((s) => seriesNow(board, s, view, nowMs)));
  if (!hero) return <HeroSkeleton />;
  return (
    <div className="flex flex-col gap-2">
      <HeroCard
        series={hero}
        net={net}
        nowMs={nowMs}
        blocked={blocked(hero, net, status, nowMs, clock)}
        // Which round Up and Down call, in a line; the series page says the rest.
        line={
          hero.lane.lane === "live"
            ? LANDING.hero.forLive
            : LANDING.hero.forRound(`${clock.clock(hero.next.startMs)}–${clock.clock(hero.next.endMs)}`)
        }
        visitor={false}
        stake={LANDING_STAKE}
        chartClassName="h-24 md:h-40"
        faces={faces(
          board.calls,
          { asset: hero.asset, cadence: hero.cadence, startMs: hero.live.startMs },
          board.house,
          [],
          clock,
        )}
      />
      {/* The no-wallet promise only where it holds: Testnet, with test funds to give (or this browser's own account). */}
      {net === "testnet" && !testOffer.closed ? (
        <p className="px-2 text-center text-body-4 text-neutral2">{LANDING.hero.stakeNote}</p>
      ) : null}
    </div>
  );
}
