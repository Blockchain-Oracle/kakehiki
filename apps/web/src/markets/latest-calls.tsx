"use client";

import type { CallRow } from "@kakehiki/db";
import Link from "next/link";
import { useClock } from "@/clock/use-clock";
import { MARKETS } from "@/copy/web";
import { AccountAvatar } from "@/kit/account-avatar";
import { cn } from "@/kit/cn";
import { Parts } from "@/kit/parts";
import { caller } from "./chart-faces";
import { formatPays, formatUsdc } from "./format";
import { seriesHref } from "./model";

/**
 * The latest calls on the market, any owner, newest first: who, which side, how much, which round, and on a live call
 * the House's face when the House filled it. It is the "who's calling now" slot: an agent's call shows its name and
 * picture and opens its page. Never blank: a quiet hour says that rounds run anyway and offers the first call.
 */
export function LatestCalls({
  calls,
  house,
  houseFace,
  mine,
  nowMs,
  emptyHref,
  className,
}: {
  calls: readonly CallRow[];
  house: string | null;
  houseFace: string;
  /** The active account's addresses, lowercase (its alias and its long-zero form), so its own calls read "You". */
  mine: readonly string[];
  nowMs: number;
  emptyHref: string;
  className?: string;
}) {
  return (
    <section
      aria-labelledby="latest-calls"
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-24 border border-surface3 bg-surface1 p-4",
        className,
      )}
    >
      <header className="px-2 pt-1">
        <h2 id="latest-calls" className="text-subheading-2 text-neutral1">
          {MARKETS.latestCalls}
        </h2>
        <p className="text-body-4 text-neutral2">{MARKETS.latestCallsBlurb}</p>
      </header>
      {calls.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-16 bg-surface2 p-4">
          <p className="text-body-3 text-neutral1">{MARKETS.noCalls}</p>
          <p className="text-body-4 text-neutral2">{MARKETS.noCallsBody}</p>
          <Link href={emptyHref} prefetch={false} className="text-button-3 text-accent1-ink hover:underline">
            {MARKETS.upOrDown("BTC")}
          </Link>
        </div>
      ) : (
        <CallList calls={calls} house={house} houseFace={houseFace} mine={mine} nowMs={nowMs} />
      )}
    </section>
  );
}

/** Calls as rows: who, which side, how much, which round, and the House's face on the live calls it filled. */
export function CallList({
  calls,
  house,
  houseFace,
  mine,
  nowMs,
  className,
}: {
  calls: readonly CallRow[];
  house: string | null;
  houseFace: string;
  mine: readonly string[];
  nowMs: number;
  className?: string;
}) {
  const clock = useClock();
  return (
    <ul className={cn("grid gap-x-2", className ?? "md:grid-cols-2 xxl:grid-cols-1")}>
      {calls.map((call) => {
        const { who, src, href } = caller(call, house, mine);
        const byHouse = call.lane === "live" && house !== null && call.filler === house;
        const pays = Number(call.payout) / Math.max(1, Number(call.stake));
        return (
          <li key={call.positionId}>
            <Link
              href={href ?? seriesHref(call.asset, call.cadence)}
              prefetch={false}
              className="flex items-center gap-3 rounded-16 px-2 py-2 outline-none hover:bg-surface2 focus-visible:bg-surface2"
            >
              <span className="relative shrink-0">
                {src ? (
                  // biome-ignore lint/performance/noImgElement: a small cached SVG face
                  <img src={src} alt="" className="size-8 rounded-full bg-surface2" />
                ) : (
                  <AccountAvatar seed={call.owner} size={32} />
                )}
                {byHouse ? (
                  // biome-ignore lint/performance/noImgElement: a data URI drawn on the server
                  <img
                    src={houseFace}
                    alt={MARKETS.filledByHouse}
                    title={MARKETS.filledByHouse}
                    className="absolute -right-1.5 -bottom-1.5 size-5 rounded-full ring-2 ring-surface1"
                  />
                ) : null}
              </span>
              <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-3">
                <span className="truncate text-body-3 text-neutral1 tabular-nums">
                  <span className={call.side === "up" ? "text-up" : "text-down"}>
                    {call.side === "up" ? MARKETS.up : MARKETS.down}
                  </span>
                  {` · ${MARKETS.callRound(call.asset, MARKETS.cadence[call.cadence], clock.clock(call.startMs))}`}
                </span>
                <span className="text-right text-body-3 text-neutral1 tabular-nums">
                  {formatUsdc(call.stake)}
                </span>
                <span className="min-w-0 text-body-4 text-neutral2">
                  <Parts
                    parts={[
                      who,
                      MARKETS.lane[call.lane],
                      byHouse && MARKETS.filledByHouse,
                      clock.ago(call.enteredAtMs, nowMs),
                    ]}
                  />
                </span>
                <span className="text-right text-body-4 text-neutral2 tabular-nums">
                  {MARKETS.pays(formatPays(pays))}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
