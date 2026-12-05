import { condition, type Network, PRICE_RULES } from "@kakehiki/core";
import type { RecordedPrice } from "@kakehiki/db";
import type { Clock } from "@/clock/clock";
import { CALLS, MARKETS, SELL } from "@/copy/web";
import { formatPrice, formatUsdc } from "./format";
import type { StrikeView } from "./model";
import { PAY_CODE, type PositionState, sweepAtMs } from "./position-model";
import type { MyPosition } from "./use-my-calls";

/** Selling back closes this long before a round ends (RoundBook's live window). */
const SELL_CLOSES_MS = 60_000;

export const dollarsOf = (p: RecordedPrice) => Number(p.price) / 10 ** p.decimals;

/** A recorded price as the Proof sheet shows it. */
export function strikeOf(p: RecordedPrice | null): StrikeView | null {
  return p
    ? { price: dollarsOf(p), observedMs: p.observedMs, source: "chain", recordedAtMs: p.recordedAtMs }
    : null;
}

export interface CallLine {
  stamp: { tone: "up" | "down" | "neutral"; text: string } | null;
  /** Where it stands, in one line. */
  line: string;
  /** Who won, at what closing price and second, once the round has a result. */
  result: string | null;
  /** It has an outcome: the result stamps, Proof and Share apply. */
  finished: boolean;
  /** A live call can still be sold back (not in the round's last minute). */
  sellable: boolean;
}

/**
 * What a call's row says, the same on a series page and in Portfolio: its stamp, where it stands, and the round's
 * result. `worth` is what the house would pay for a live call now: a series page passes it (null while it has no live
 * price), Portfolio leaves it out and says when the round ends instead.
 */
export function callLine(
  p: MyPosition,
  state: PositionState,
  ctx: {
    net: Network;
    nowMs: number;
    clock: Clock;
    money: (text: string) => string;
    worth?: bigint | null;
    /** The account accepts USDC now (associated): a payment that waited can be collected here. */
    acceptsUsdc?: boolean;
  },
): CallLine {
  const { net, nowMs, money, clock } = ctx;
  const side = p.side === "up" ? MARKETS.up : MARKETS.down;
  const getIf = CALLS.getIf(money(formatUsdc(BigInt(p.payout))), side);
  const result =
    p.round.close && p.round.upWon !== null
      ? CALLS.result(
          p.round.upWon ? MARKETS.up : MARKETS.down,
          formatPrice(dollarsOf(p.round.close)),
          clock.clock(p.round.close.observedMs - (p.round.close.observedMs % 1000), true),
        )
      : null;
  const open = (line: string, sellable = false): CallLine => ({
    stamp: null,
    line,
    result: null,
    finished: false,
    sellable,
  });
  const done = (tone: "up" | "down" | "neutral", text: string, line: string): CallLine => ({
    stamp: { tone, text },
    line,
    result,
    finished: true,
    sellable: false,
  });

  switch (state.kind) {
    case "next":
      return open(`${CALLS.starts(clock.clock(p.startMs))} · ${getIf}`);
    case "live": {
      if (nowMs >= p.endMs - SELL_CLOSES_MS) {
        return open(`${condition("sell-back-closed", net).copy} · ${getIf}`);
      }
      if (ctx.worth === undefined) return open(`${CALLS.liveEnds(clock.clock(p.endMs))} · ${getIf}`, true);
      return ctx.worth === null
        ? open(`${SELL.notYet} · ${getIf}`)
        : open(`${CALLS.worth(money(formatUsdc(ctx.worth)))} · ${getIf}`, true);
    }
    case "selling":
      return open(CALLS.selling);
    case "waiting": {
      const close = p.round.close;
      if (!close) return open(CALLS.waitingPrice(clock.clock(p.endMs, true)));
      const finalAt = close.recordedAtMs + PRICE_RULES.finalAfterS * 1000;
      return open(nowMs < finalAt ? CALLS.recorded(Math.ceil((finalAt - nowMs) / 1000)) : CALLS.settling);
    }
    case "stuck":
      return open(CALLS.stuck);
    case "won":
      return done(
        "up",
        CALLS.stamp.won,
        state.paid
          ? CALLS.paid(money(formatUsdc(state.amount)))
          : state.paying
            ? CALLS.paying(money(formatUsdc(state.amount)))
            : CALLS.toCollect(money(formatUsdc(state.amount))),
      );
    case "lost":
      return done("down", CALLS.stamp.lost, CALLS.lost(money(formatUsdc(BigInt(p.stake)))));
    case "claimable":
      return done(
        "up",
        CALLS.stamp.won,
        // An account that accepts USDC now can take the payment itself: the reason it waited no longer holds.
        state.code !== PAY_CODE.frozen && ctx.acceptsUsdc
          ? CALLS.acceptsNow
          : condition(state.code === PAY_CODE.frozen ? "payout-frozen" : "payout-unassociated", net).copy,
      );
    case "voided":
      return done(
        "neutral",
        CALLS.stamp.voided,
        condition("round-voided-unrefunded", net, {
          amount: money(formatUsdc(state.amount)),
          time: clock.clock(sweepAtMs(p.endMs)),
        }).copy,
      );
    case "refunded":
      return done("neutral", CALLS.stamp.refunded, CALLS.refunded(money(formatUsdc(state.amount))));
    case "sold":
      return done("neutral", CALLS.stamp.sold, CALLS.soldFor(money(formatUsdc(state.proceeds))));
  }
}
