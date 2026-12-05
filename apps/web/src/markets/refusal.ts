import {
  type Asset,
  type Cadence,
  type Condition,
  condition,
  houseVaultAbi,
  type Network,
  roundBookAbi,
} from "@kakehiki/core";
import { decodeErrorResult, type Hex } from "viem";
import type { Clock } from "@/clock/clock";
import { formatUsdc } from "@/format";
import { formatCents, formatCountdown } from "./format";
import { ASSET_SLUG } from "./model";
import type { Lane, Side } from "./ticket-model";

/** A contract refusal by name, with its arguments; null when the data isn't one of RoundBook's or the vault's errors. */
export function decodeRefusal(revert: Hex | null): { name: string; args: readonly unknown[] } | null {
  if (!revert) return null;
  for (const abi of [roundBookAbi, houseVaultAbi]) {
    try {
      const decoded = decodeErrorResult({ abi, data: revert });
      return { name: decoded.errorName, args: decoded.args ?? [] };
    } catch {
      // Not this contract's error.
    }
  }
  return null;
}

const dollars = (units: bigint) => `$${formatUsdc(units)}`;
const DAY_MS = 86_400_000;

/**
 * A refused call in the graph's words, so the review says it as the ticket would have: the round's lane closed, a
 * vault limit with the amount that fits, the price moved, the House holding or paused. `null` for a refusal with no
 * condition of its own (the review then names the contract's error).
 */
export function refusalCondition(
  revert: Hex | null,
  ctx: {
    net: Network;
    asset: Asset;
    cadence: Cadence;
    lane: Lane;
    side: Side;
    /** The held round's window and the one after it, ms. */
    startMs: number;
    endMs: number;
    nextStartMs: number;
    nextEndMs: number;
    heldPrice: number;
    stake: bigint;
    /** The vault's spending limit for this account now, base units. */
    allowance: bigint | undefined;
    /** When the live round's opening price turns final on chain, as the page reads it; null when not recorded yet. */
    liveOpensAtMs: number | null;
    nowMs: number;
    /** When the vault's day began (its drawdown anchor), for "back at {time}". */
    anchorAtMs: number | null;
    clock: Clock;
  },
): Condition | null {
  const refusal = decodeRefusal(revert);
  if (!refusal) return null;
  const { net } = ctx;
  const slug = { asset: ASSET_SLUG[ctx.asset], cadence: ctx.cadence };
  const arg = (i: number) => refusal.args[i] as bigint;
  const side = ctx.side === "up" ? "Up" : "Down";
  switch (refusal.name) {
    case "RoundNotNext":
    case "RoundNextClosed":
      return condition("round-next-closed", net, {
        time: ctx.clock.clock(ctx.startMs),
        nextTime: ctx.clock.clock(ctx.nextStartMs),
        ...slug,
      });
    case "RoundLiveNotOpen": {
      // The chain checks with its own clock, which can trail the page's by a few seconds: never "0 s".
      const s =
        ctx.liveOpensAtMs === null ? 5 : Math.max(1, Math.ceil((ctx.liveOpensAtMs - ctx.nowMs) / 1000));
      return condition("round-live-not-open", net, { s });
    }
    case "RoundLiveClosed":
    case "RoundClosed":
      return condition("round-live-closed", net, {
        mmss: formatCountdown(Math.max(0, ctx.endMs - ctx.nowMs)),
        nextTime: ctx.clock.clock(ctx.endMs),
        ...slug,
      });
    case "BelowMin":
      return condition("below-min", net, { min: dollars(arg(0)) });
    case "OverPerTrade":
      return condition("over-per-trade", net, { cap: dollars(arg(0)) });
    case "OverPerPosition":
    case "HouseSideFull": {
      // The cap and the room are payouts; the stake that fits is that payout at the held price.
      const payout = arg(0);
      const fits = (payout * BigInt(Math.round(ctx.heldPrice * 1e6))) / BigInt(1e6);
      return condition("house-side-full", net, { left: dollars(fits), side });
    }
    case "HouseAtLimit":
      return condition("house-at-limit", net, { mmss: formatCountdown(Math.max(0, ctx.endMs - ctx.nowMs)) });
    case "PriceMoved": {
      const payout = arg(0);
      const now = payout > BigInt(0) ? Number(ctx.stake) / Number(payout) : ctx.heldPrice;
      return condition("quote-moved", net, {
        now: formatCents(now).replace("¢", ""),
        was: formatCents(ctx.heldPrice).replace("¢", ""),
      });
    }
    case "HouseHolding":
      return condition("house-holding", net);
    case "MarketsPaused":
    case "HouseDown":
      return condition("house-paused", net, {
        time: ctx.anchorAtMs ? ctx.clock.clock(ctx.anchorAtMs + DAY_MS) : "tomorrow",
      });
    case "PullFailed":
      // The vault couldn't take the stake: the spending limit is short, or the USDC isn't there.
      return ctx.allowance !== undefined && ctx.allowance < ctx.stake
        ? condition("spend-limit-short", net, { amount: dollars(ctx.stake) })
        : condition("balance-short", net, { balance: "less than the amount" });
    default:
      return null;
  }
}
