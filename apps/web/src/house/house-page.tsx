"use client";

import { condition, HOUSE_RULES, marketLive, type Network, type VaultStatus } from "@kakehiki/core";
import type { TopicDecision } from "@kakehiki/hedera";
import { ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { Clock } from "@/clock/clock";
import { useClock } from "@/clock/use-clock";
import { HOUSE, MARKETS } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { useHydrated } from "@/kit/use-hydrated";
import { useNow } from "@/live/clock";
import { liveStream, useLive } from "@/live/stream";
import { freshStatus } from "@/markets/series-now";
import { useBoard } from "@/markets/use-board";
import type { HouseAnswer, NavRange } from "@/server/house";
import type { Board } from "@/server/market";
import { useDeviceSettings } from "@/settings/store";
import { useNetworkSwitch } from "@/shell/network-switch";
import { hashscanAccount, hashscanAt } from "@/wallet/sign";
import { Capital, CapitalSkeleton } from "./capital";
import { type HouseState, houseState } from "./model";
import { HouseRail } from "./rail";
import { HouseRecords } from "./records";
import { useHeldHouse, useHouse, useHouseRefresh } from "./use-house";

const DAY_MS = 86_400_000;

/**
 * The House (surfaces/web.md §House): who it is and whether it takes calls now, in words with its own reason; its
 * capital over time; its limits, exposure, safety checks, agent and contracts in the rail; its books by day, its
 * settlements with proofs and its decisions below. Network-specific: Mainnet says it isn't open yet.
 */
export function HousePage({
  initialBoard,
  initialHouse,
  houseFace,
}: {
  initialBoard: Board | null;
  initialHouse: HouseAnswer | null;
  houseFace: string;
}) {
  const hydrated = useHydrated();
  const settings = useDeviceSettings();
  const net: Network = hydrated ? settings.network : (initialBoard?.net ?? settings.network);
  const { board, error: boardFailed, refetch: retryBoard } = useBoard(net, initialBoard);
  const view = useLive(net);
  const nowMs = useNow(board?.nowMs ?? initialBoard?.nowMs ?? 0);
  const [range, setRange] = useState<NavRange>("1D");
  const house = useHouse(net, range, initialHouse?.nav && initialBoard?.net === net ? initialHouse : null);
  useHouseRefresh(net);

  const live = marketLive(net);
  const status = board ? freshStatus(board, view) : null;
  const vault = status?.vault ?? null;
  const state = houseState(live, vault);
  const held = useHeldHouse(house, net);
  const agent = held?.agent ?? null;

  return (
    <div className="flex flex-col gap-8">
      <Header
        net={net}
        state={state}
        unread={state === "unknown" && boardFailed && !vault}
        face={houseFace}
        account={agent?.account ?? null}
      />
      {state === "notLive" ? (
        <NotLive net={net} />
      ) : state !== "taking" && state !== "unknown" ? (
        <StopCard
          net={net}
          state={state}
          vault={vault}
          hold={agent?.hold ?? null}
          floatNow={agent?.hbar ?? null}
        />
      ) : null}
      {state === "notLive" ? null : (
        // One column (capital, records, then the rail) until the rail fits beside them at 1280.
        <div className="grid gap-8 xxl:grid-cols-[minmax(0,1fr)_340px] xxl:grid-rows-[auto_1fr] xxl:items-start xxl:gap-x-16">
          {vault ? (
            <Capital
              net={net}
              vault={vault}
              house={house}
              held={held}
              range={range}
              onRange={setRange}
              nowMs={nowMs}
              onRetry={() => {
                // A stale reading means the live stream stopped too: read the vault now and reconnect the stream.
                retryBoard();
                liveStream().retry();
              }}
              className="min-w-0 xxl:col-start-1 xxl:row-start-1"
            />
          ) : boardFailed ? (
            <VaultFailed onRetry={retryBoard} className="xxl:col-start-1 xxl:row-start-1" />
          ) : (
            <CapitalSkeleton className="xxl:col-start-1 xxl:row-start-1" />
          )}
          <HouseRecords
            net={net}
            agent={agent}
            agentState={house}
            className="min-w-0 xxl:col-start-1 xxl:row-start-2"
          />
          <HouseRail
            net={net}
            board={board}
            status={status}
            agent={agent}
            agentState={house}
            held={held}
            nowMs={nowMs}
            vaultFailed={boardFailed && !vault}
            className="xxl:col-start-2 xxl:row-span-2 xxl:row-start-1"
          />
        </div>
      )}
    </div>
  );
}

const PILL: Record<HouseState, { dot: string; text: string }> = {
  taking: { dot: "bg-success", text: "text-success" },
  holding: { dot: "bg-warning", text: "text-warning-ink" },
  atLimit: { dot: "bg-warning", text: "text-warning-ink" },
  paused: { dot: "bg-critical", text: "text-critical" },
  notLive: { dot: "bg-neutral3", text: "text-neutral2" },
  unknown: { dot: "bg-neutral3", text: "text-neutral2" },
};

function Header({
  net,
  state,
  unread,
  face,
  account,
}: {
  net: Network;
  state: HouseState;
  /** The vault couldn't be read (not merely not read yet): the pill says so, as the vault card does. */
  unread: boolean;
  face: string;
  account: string | null;
}) {
  return (
    <header className="flex flex-col gap-4">
      <Breadcrumb />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {/* biome-ignore lint/performance/noImgElement: a generated SVG data URI */}
        <img src={face} alt="" aria-hidden className="size-12 shrink-0 rounded-full bg-surface2 md:size-16" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-subheading-1 text-neutral1 md:text-heading-3">{HOUSE.heading}</h1>
            <span
              role="status"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full bg-surface2 px-2.5 py-1 text-button-4",
                PILL[state].text,
              )}
            >
              <span aria-hidden className={cn("size-2 rounded-full", PILL[state].dot)} />
              {unread ? HOUSE.status.unread : HOUSE.status[state]}
            </span>
          </div>
          <p className="text-body-3 text-neutral2">{HOUSE.line}</p>
        </div>
        {account ? (
          <HashscanLink
            href={hashscanAccount(net, account)}
            className="basis-full text-body-3 font-mono sm:basis-auto"
          >
            {account}
          </HashscanLink>
        ) : null}
      </div>
    </header>
  );
}

/** Markets › House: static, so the loading page shows it too and the header doesn't move when the page arrives. */
function Breadcrumb() {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-body-3 text-neutral2">
      <Link href="/" className="hover:text-neutral1">
        {HOUSE.crumb}
      </Link>
      <ChevronRight aria-hidden className="size-4 text-neutral3" />
      <span aria-current="page" className="text-neutral1">
        {HOUSE.title}
      </span>
    </nav>
  );
}

const pct = (bps: number) => `${bps / 100}%`;

/** The words for one failed check of a hold: what it reads now, and what lets new risk resume. */
function holdWords(
  check: { name: string; value: string; limit: string },
  floatNow: number | null,
  atMs: number,
  clock: Clock,
): { reason: string; resume: string } {
  const { criticalHbar } = HOUSE_RULES.float;
  const { resumeLossBps, resumeDrawdown24hBps } = HOUSE_RULES.hold;
  if (check.name === "HBAR float") {
    return {
      reason:
        floatNow === null
          ? HOUSE.hold.floatAt(check.value.replace(" HBAR", ""), clock.clock(atMs), criticalHbar)
          : HOUSE.hold.float(floatNow.toFixed(2), criticalHbar),
      resume: HOUSE.hold.resumeFloat(criticalHbar),
    };
  }
  if (check.name === "loss of principal")
    return { reason: HOUSE.hold.loss(check.value), resume: HOUSE.hold.resumeLoss(pct(resumeLossBps)) };
  if (check.name === "24 h drawdown")
    return {
      reason: HOUSE.hold.drawdown(check.value),
      resume: HOUSE.hold.resumeDrawdown(pct(resumeDrawdown24hBps)),
    };
  return { reason: HOUSE.hold.other(check.name, check.value, check.limit), resume: "" };
}

/**
 * Why the House takes no new calls now, in three short lines: the reason with today's number, what lets it resume, and
 * since when with its record on HCS. Other stops use the graph's words.
 */
function StopCard({
  net,
  state,
  vault,
  hold,
  floatNow,
}: {
  net: Network;
  state: Exclude<HouseState, "taking" | "notLive" | "unknown">;
  vault: VaultStatus | null;
  hold: TopicDecision | null;
  /** The House agent's HBAR now, so the banner and the agent card read the same number. */
  floatNow: number | null;
}) {
  const clock = useClock();
  const said =
    state === "holding"
      ? condition("house-holding", net)
      : state === "atLimit"
        ? null
        : vault?.paused
          ? condition("maintenance", net)
          : condition("house-paused", net, {
              time: vault?.anchorAtMs ? clock.clock(vault.anchorAtMs + DAY_MS) : "tomorrow",
            });
  const reason = state === "holding" && hold?.action === "hold_new_risk" ? hold : null;
  const words = (reason?.checks.filter((c) => !c.pass) ?? []).map((c) =>
    holdWords(c, floatNow, reason?.atMs ?? 0, clock),
  );
  const resume = words.map((w) => w.resume).filter(Boolean);
  const tone = state === "paused" ? "text-critical" : "text-warning-ink";
  return (
    <section
      aria-labelledby="house-stop"
      className={cn(
        "flex flex-col gap-1.5 rounded-20 p-4 md:p-5",
        state === "paused" ? "bg-critical-secondary" : "bg-warning-secondary",
      )}
    >
      <h2 id="house-stop" className={cn("text-subheading-2", tone)}>
        {state === "holding"
          ? words.length > 0
            ? HOUSE.hold.title(words.map((w) => w.reason).join("; "))
            : HOUSE.hold.titleBare
          : state === "atLimit"
            ? HOUSE.checks.unseeded
            : said?.copy}
      </h2>
      <p className="text-body-3 text-neutral1">
        {state === "holding"
          ? [...(reason ? resume : [HOUSE.hold.noRecord]), HOUSE.hold.settle].join(" · ")
          : HOUSE.checks.blurb}
      </p>
      {reason ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-3">
          <span className="text-neutral2 tabular-nums">
            {HOUSE.hold.since(`${clock.clock(reason.atMs)} ${clock.zoneName}`)}
          </span>
          <HashscanLink href={hashscanAt(net, reason.consensus)}>
            {HOUSE.hold.record(reason.sequence)}
          </HashscanLink>
        </p>
      ) : null}
    </section>
  );
}

/** The vault couldn't be read: what's missing and Retry, where its capital would be. */
function VaultFailed({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start gap-3 rounded-24 border border-surface3 bg-surface1 p-6 sm:p-8",
        className,
      )}
    >
      <h2 className="text-heading-3 text-neutral1">{HOUSE.vaultFailed}</h2>
      <p className="text-body-2 text-neutral2">{HOUSE.vaultFailedBody}</p>
      <Button size="small" emphasis="secondary" onClick={onRetry}>
        <RefreshCw aria-hidden />
        {MARKETS.retry}
      </Button>
    </div>
  );
}

/** Mainnet before its vault is funded: the graph's words and the switch to Testnet. */
function NotLive({ net }: { net: Network }) {
  const notice = condition("network-not-live", net);
  const { requestSwitch } = useNetworkSwitch();
  return (
    <section className="flex flex-col items-start gap-3 rounded-20 bg-surface2 p-5">
      <p className="text-body-1 text-neutral1">{notice.copy}</p>
      {notice.fixCopy ? (
        <Button size="small" emphasis="secondary" onClick={() => requestSwitch("testnet")}>
          {notice.fixCopy}
        </Button>
      ) : null}
    </section>
  );
}

/** While the server reads the board and the House. */
export function HouseSkeleton() {
  // The page's own shape, so nothing moves when it fills in: the header, the capital, the records' tabs and rows, and
  // the rail beside them from 1280 (under them before).
  return (
    <div role="status" aria-busy className="flex flex-col gap-8">
      <span className="sr-only">{HOUSE.loading}</span>
      <div className="flex flex-col gap-4">
        <Breadcrumb />
        <div className="flex items-center gap-4">
          <span className="size-12 animate-pulse rounded-full bg-skeleton md:size-16" />
          <span className="flex flex-col gap-2">
            <span className="h-8 w-48 animate-pulse rounded-12 bg-skeleton" />
            <span className="h-4 w-64 animate-pulse rounded-8 bg-skeleton max-sm:w-48" />
          </span>
        </div>
      </div>
      <div className="grid gap-8 xxl:grid-cols-[minmax(0,1fr)_340px] xxl:items-start xxl:gap-x-16">
        <div className="flex min-w-0 flex-col gap-8">
          <CapitalSkeleton />
          <div className="flex flex-col gap-4">
            <div className="flex gap-6 border-b border-surface3 pb-3">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-5 w-20 animate-pulse rounded-8 bg-skeleton" />
              ))}
            </div>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-14 animate-pulse rounded-12 bg-skeleton" />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <span className="h-56 animate-pulse rounded-20 bg-skeleton" />
          <span className="h-40 animate-pulse rounded-20 bg-skeleton" />
        </div>
      </div>
    </div>
  );
}
