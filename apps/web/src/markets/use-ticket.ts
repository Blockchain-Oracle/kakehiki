"use client";

import { type Condition, condition, type Network } from "@kakehiki/core";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Clock } from "@/clock/clock";
import { useClock } from "@/clock/use-clock";
import { NAV, TICKET } from "@/copy/web";
import type { LiveStatus } from "@/server/live-hub";
import {
  type ActiveAccount,
  useAccountSnapshot,
  useConnections,
  useSpendingLimit,
} from "@/wallet/active-account";
import type { AccountSnapshot } from "@/wallet/mirror";
import { type Readiness, readiness } from "@/wallet/readiness";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { formatCountdown } from "./format";
import { ASSET_SLUG, finalAt, type SeriesQuote, type SideQuote } from "./model";
import type { SeriesNow } from "./series-now";
import {
  amountCheck,
  houseRoom,
  type Lane,
  type Limits,
  ladder,
  limitsOf,
  maxStake,
  parseAmount,
  type Side,
  type TicketButton,
} from "./ticket-model";

export interface TicketState {
  net: Network;
  series: SeriesNow;
  status: LiveStatus | null;
  nowMs: number;
  lane: Lane;
  setLane: (lane: Lane) => void;
  side: Side | null;
  setSide: (side: Side) => void;
  amountText: string;
  setAmountText: (text: string) => void;
  amount: number;
  /** Both sides' prices on the chosen lane; null while it doesn't take calls. */
  laneQuote: SeriesQuote | null;
  /** The chosen side's price. */
  quote: SideQuote | null;
  limits: Limits | null;
  /** The most the House takes on the chosen side, in stake dollars. */
  room: number | null;
  /** What the House can take on each side now (shown before a side is chosen). */
  rooms: { up: number; down: number } | null;
  max: number | null;
  account: ActiveAccount | null;
  snapshot: AccountSnapshot | null | undefined;
  spendingLimit: bigint | undefined;
  readiness: Readiness | null;
  /** USDC held, in dollars; null with no account or while it's read. */
  balance: number | null;
  check: Condition | null;
  closed: Condition | null;
  stop: Condition | null;
  button: TicketButton;
  reviewOpen: boolean;
  setReviewOpen: (open: boolean) => void;
}

/** Why the chosen lane can't take a call this second (the other lane may). */
function closedOn(
  lane: Lane,
  series: SeriesNow,
  net: Network,
  nowMs: number,
  clock: Clock,
): Condition | null {
  const slug = { asset: ASSET_SLUG[series.asset], cadence: series.cadence };
  if (lane === "next") {
    if (series.lane.lane === "next" && nowMs >= series.lane.closesAtMs) {
      return condition("round-next-closed", net, {
        time: clock.clock(series.next.startMs),
        nextTime: clock.clock(series.next.endMs),
        ...slug,
      });
    }
    return null;
  }
  if (series.lane.lane === "live") return null;
  if (series.lane.live === "closed") {
    return condition("round-live-closed", net, {
      mmss: formatCountdown(series.next.startMs - nowMs),
      nextTime: clock.clock(series.next.startMs),
      ...slug,
    });
  }
  const opens = finalAt(series.live.strike) ?? series.live.startMs + 35_000;
  return condition("round-live-not-open", net, { s: Math.max(1, Math.ceil((opens - nowMs) / 1000)) });
}

/**
 * The ticket's state, once per series page: the side, amount and lane chosen (a `?side=`, `?round=` and `?usd=` link sets
 * them), the account's readiness, what the House can take, the checks as you type and the button's label. The
 * rail, the inline ticket and the phone sheet all draw from it, and the review reads it.
 */
export function useTicket(input: {
  net: Network;
  series: SeriesNow;
  status: LiveStatus | null;
  stop: Condition | null;
  nowMs: number;
}): TicketState {
  const clock = useClock();
  const { net, series, status, nowMs } = input;
  const params = useSearchParams();
  const [side, setSide] = useState<Side | null>(() => {
    const s = params.get("side");
    return s === "up" || s === "down" ? s : null;
  });
  const [lanePick, setLane] = useState<Lane | null>(() => {
    const r = params.get("round");
    return r === "live" || r === "next" ? r : null;
  });
  // A voice card's link carries the amount it heard (`?usd=`).
  const [amountText, setAmountText] = useState(() => {
    const usd = Number(params.get("usd"));
    return Number.isFinite(usd) && usd > 0 && usd <= 1_000 ? String(usd) : "";
  });
  const [reviewOpen, setReviewOpen] = useState(false);

  // Unchosen, the ticket follows the lane that takes calls now.
  const lane: Lane = lanePick ?? series.lane.lane;
  const amount = parseAmount(amountText);
  const laneQuote = lane === "live" ? (series.lane.lane === "live" ? series.quote : null) : series.nextQuote;
  const quote = laneQuote && side ? laneQuote[side] : null;
  const limits = limitsOf(status);
  const room = quote && limits ? houseRoom(lane, quote, limits) : null;
  // Before a side is chosen, what the House can take on each.
  const rooms =
    laneQuote && limits
      ? { up: houseRoom(lane, laneQuote.up, limits), down: houseRoom(lane, laneQuote.down, limits) }
      : null;

  const { active, restoring } = useConnections();
  const session = useWalletConnectSession();
  const snapshotQuery = useAccountSnapshot(active);
  const snapshot = snapshotQuery.data;
  const spending = useSpendingLimit(snapshot?.accountId ?? active?.accountId);
  const ready =
    active && !snapshotQuery.isPending
      ? readiness({
          account: active,
          network: net,
          snapshot,
          limit: spending.data,
          sessionHasHedera: session.hederaAccounts.length > 0,
        })
      : null;
  const balance = active && snapshot !== undefined ? Number(snapshot?.usdc ?? BigInt(0)) / 1e6 : null;
  const max = limits ? maxStake(balance, limits, room) : null;
  const check = limits ? amountCheck({ net, amount, side, limits, room, balance }) : null;
  const closed = closedOn(lane, series, net, nowMs, clock);

  const button = ladder({
    labels: { ...TICKET.label, reconnecting: NAV.reconnectingShort, checking: TICKET.checking },
    hasAccount: active !== null,
    restoring,
    readiness: ready,
    side,
    amount,
    check,
    stop: input.stop,
    closed,
  });

  // A voice card's Confirm (`?review=1`) opens the review once the ticket can take the call; its Change leaves the
  // filled ticket to edit.
  const wantsReview = useRef(params.get("review") === "1");
  useEffect(() => {
    if (!wantsReview.current || button.kind !== "review") return;
    wantsReview.current = false;
    setReviewOpen(true);
  }, [button.kind]);

  return {
    net,
    series,
    status,
    nowMs,
    lane,
    setLane,
    side,
    setSide,
    amountText,
    setAmountText,
    amount,
    laneQuote,
    quote,
    limits,
    room,
    rooms,
    max,
    account: active,
    snapshot,
    spendingLimit: spending.data,
    readiness: ready,
    balance,
    check,
    closed,
    stop: input.stop,
    button,
    reviewOpen,
    setReviewOpen,
  };
}
