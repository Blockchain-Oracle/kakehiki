/**
 * The News trader's gate (flows/agents.md §2): the model proposes, code disposes. Each owner limit at the edge where
 * it turns a call into a hold, an ask or a block.
 *   pnpm --filter @kakehiki/agents test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DecisionContext, Verdict } from "./context";
import { rule } from "./gate";

const NOW_S = 1_800_000_000;

function ctx(over: Partial<DecisionContext["limits"]> = {}, autonomy: "watch" | "ask" | "auto" = "auto") {
  return {
    nowMs: NOW_S * 1000,
    agent: { name: "Test", persona: "careful", instructions: "", autonomy },
    assets: [],
    series: [
      {
        asset: "BTC",
        cadence: "5m",
        startS: NOW_S + 120,
        closesS: NOW_S + 110,
        up: 0.5,
        down: 0.5,
        calledAlready: false,
      },
    ],
    headlines: [],
    limits: {
      perTradeUsd: 1,
      perDayUsd: 5,
      spentTodayUsd: 0,
      minStakeUsd: 0.3,
      houseTradeCapUsd: 1,
      ownerUsdc: 10,
      ownerAllowance: 10,
      askAboveUsd: null,
      stopAfterLosses: null,
      lossStreak: 0,
      ...over,
    },
    memory: { knows: [], saw: [], learned: [] },
    triggers: [{ kind: "schedule" }],
  } as DecisionContext;
}

const call = (stakeUsd: number, chance = 0.7): Verdict => ({
  action: "call",
  asset: "BTC",
  cadence: "5m",
  side: "up",
  stakeUsd,
  chance,
  why: "fresh headline",
  headlines: [],
  rejected: [],
});

const state = { floatHbar: 5, houseHolding: false };

describe("gate", () => {
  it("acts on its own within every limit", () => {
    assert.equal(rule(ctx(), call(0.8), state).outcome, "act");
  });

  it("trims a stake to the per-trade limit, never adds", () => {
    const r = rule(ctx(), call(3), state);
    assert.equal(r.call?.stakeUsd, 1);
    assert.equal(r.outcome, "act");
  });

  it("only watches when set to watch", () => {
    const r = rule(ctx({}, "watch"), call(0.8), state);
    assert.equal(r.outcome, "hold");
    assert.equal(r.condition, "agent-watch-only");
  });

  it("asks first above the owner's line, acts at or under it", () => {
    const above = rule(ctx({ askAboveUsd: 0.5 }), call(0.8), state);
    assert.equal(above.outcome, "asked");
    assert.equal(above.condition, "agent-ask-above");
    assert.equal(rule(ctx({ askAboveUsd: 0.8 }), call(0.8), state).outcome, "act");
  });

  it("blocks once its losses in a row reach the owner's stop, not before", () => {
    const at = rule(ctx({ stopAfterLosses: 3, lossStreak: 3 }), call(0.8), state);
    assert.equal(at.outcome, "blocked");
    assert.equal(at.condition, "agent-loss-streak");
    assert.equal(rule(ctx({ stopAfterLosses: 3, lossStreak: 2 }), call(0.8), state).outcome, "act");
  });

  it("holds when the edge over the price is under the minimum", () => {
    assert.equal(rule(ctx(), call(0.8, 0.52), state).outcome, "hold");
  });
});
