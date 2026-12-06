import { PAY_CODE, positionState } from "./position-model";
import type { MyPosition } from "./use-my-calls";

export interface NeedsYou {
  /** Won and not paid yet: one Collect pays them all. */
  wins: { positions: MyPosition[]; owed: bigint };
  /** Voided rounds whose stake hasn't come back: Get my stake back, before the hourly sweep does it. */
  voided: { positions: MyPosition[]; owed: bigint };
  /** Payments the vault kept (the account refused USDC): one claim takes them all, here or to another address. */
  waiting: { count: number; owed: bigint; frozen: boolean };
  /** Rounds nobody finished in time: collecting finishes them. */
  stuck: MyPosition[];
  /** How many calls need the person, all kinds together. */
  count: number;
}

/**
 * What an account's calls need from it now, grouped by the one action that settles each group (D40, D41): the same
 * reading for Portfolio, the Markets home strip and the account panel. Reads unsettled and unpaid calls whatever their
 * age, which is what `/api/market/mine` always returns.
 */
export function needsYouOf(positions: readonly MyPosition[], nowMs: number): NeedsYou {
  const out: NeedsYou = {
    wins: { positions: [], owed: BigInt(0) },
    voided: { positions: [], owed: BigInt(0) },
    waiting: { count: 0, owed: BigInt(0), frozen: false },
    stuck: [],
    count: 0,
  };
  for (const p of positions) {
    const state = positionState(p, nowMs);
    if (state.kind === "won" && !state.paid && !state.paying) {
      out.wins.positions.push(p);
      out.wins.owed += state.amount;
    } else if (state.kind === "voided") {
      out.voided.positions.push(p);
      out.voided.owed += state.amount;
    } else if (state.kind === "claimable") {
      out.waiting.count += 1;
      out.waiting.owed += state.amount;
      if (state.code === PAY_CODE.frozen) out.waiting.frozen = true;
    } else if (state.kind === "stuck") {
      out.stuck.push(p);
    } else continue;
    out.count += 1;
  }
  return out;
}
