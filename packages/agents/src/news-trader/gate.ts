import { AGENT_FLOAT, NEWS_TRADER } from "@kakehiki/core";
import type { DecisionContext, Ruling, Verdict } from "./context";

/** Seconds a call needs before its round's calls close: sign, reach consensus, and the relay's view to catch up. */
const LAND_MARGIN_S = 15;

const money = (n: number) => `$${n.toFixed(2)}`;

/**
 * The gate after the model (flows/agents.md §2): the model proposes, code disposes. Every limit is re-checked here,
 * each with who enforces it, so a check the gate misses is still refused on chain (the contract's and Hedera's own
 * checks are listed too, as what will be enforced). The result is the decision's outcome and its `checks`.
 */
export function rule(
  ctx: DecisionContext,
  verdict: Verdict,
  state: { floatHbar: number; houseHolding: boolean },
): Ruling {
  const checks: Ruling["checks"] = [];
  const add = (
    name: string,
    limit: string,
    value: string,
    pass: boolean,
    enforcer: Ruling["checks"][number]["enforcer"],
  ) => {
    checks.push({ name, limit, value, pass, enforcer });
    return pass;
  };
  const dayLeft = Math.max(0, ctx.limits.perDayUsd - ctx.limits.spentTodayUsd);

  if (verdict.action === "hold" || !verdict.asset || !verdict.cadence || !verdict.side || !verdict.stakeUsd) {
    add("budget left today", money(ctx.limits.perDayUsd), money(dayLeft), true, "contract");
    return { outcome: "hold", condition: null, checks, call: null, why: verdict.why };
  }

  const series = ctx.series.find((s) => s.asset === verdict.asset && s.cadence === verdict.cadence);
  const nowS = Math.floor(ctx.nowMs / 1000);
  const price = series ? (verdict.side === "up" ? series.up : series.down) : 0;
  // Stakes are whole cents; never above what the limits allow (the gate trims, it never adds).
  const stake =
    Math.floor(
      Math.min(verdict.stakeUsd, ctx.limits.perTradeUsd, dayLeft, ctx.limits.houseTradeCapUsd) * 100,
    ) / 100;
  const call = series
    ? {
        asset: verdict.asset,
        cadence: verdict.cadence,
        side: verdict.side,
        stakeUsd: stake,
        price,
        startS: series.startS,
      }
    : null;

  let blocked: string | null = null;
  const block = (condition: string) => {
    blocked ??= condition;
  };

  if (
    !add(
      "round open for calls",
      `closes ${series ? new Date(series.closesS * 1000).toISOString().slice(11, 19) : "—"}`,
      `${series ? series.closesS - nowS : 0} s left`,
      !!series && series.closesS - nowS > LAND_MARGIN_S,
      "contract",
    )
  )
    block("round-closed");
  if (!add("one call per round", "1", series?.calledAlready ? "1" : "0", !series?.calledAlready, "gate"))
    block("agent-called-round");
  if (
    !add(
      "minimum stake",
      money(ctx.limits.minStakeUsd),
      money(stake),
      stake >= ctx.limits.minStakeUsd,
      "contract",
    )
  )
    block(dayLeft < ctx.limits.minStakeUsd ? "agent-limit-day" : "agent-limit-trade");
  if (
    !add(
      "per trade (AgentPolicy)",
      money(ctx.limits.perTradeUsd),
      money(stake),
      stake <= ctx.limits.perTradeUsd,
      "contract",
    )
  )
    block("agent-limit-trade");
  if (
    !add(
      "today's budget (AgentPolicy)",
      money(ctx.limits.perDayUsd),
      `${money(ctx.limits.spentTodayUsd)} + ${money(stake)}`,
      ctx.limits.spentTodayUsd + stake <= ctx.limits.perDayUsd + 1e-9,
      "contract",
    )
  )
    block("agent-limit-day");
  if (
    !add(
      "owner's allowance to the vault (Hedera)",
      money(stake),
      money(ctx.limits.ownerAllowance),
      ctx.limits.ownerAllowance >= stake,
      "hedera",
    )
  )
    block("agent-budget-used");
  if (
    !add("owner's USDC", money(stake), money(ctx.limits.ownerUsdc), ctx.limits.ownerUsdc >= stake, "hedera")
  )
    block("agent-budget-used");
  if (
    !add(
      "House per-trade cap",
      money(ctx.limits.houseTradeCapUsd),
      money(stake),
      stake <= ctx.limits.houseTradeCapUsd,
      "house",
    )
  )
    block("agent-limit-trade");
  if (
    !add("House taking new risk", "yes", state.houseHolding ? "holding" : "yes", !state.houseHolding, "house")
  )
    block("house-hold");
  if (
    !add(
      "HBAR for fees",
      `${AGENT_FLOAT.minToActHbar} HBAR`,
      `${state.floatHbar.toFixed(2)} HBAR`,
      state.floatHbar >= AGENT_FLOAT.minToActHbar,
      "gate",
    )
  )
    block("agent-no-hbar");
  if (ctx.limits.stopAfterLosses !== null) {
    if (
      !add(
        "losses in a row",
        `stop at ${ctx.limits.stopAfterLosses}`,
        String(ctx.limits.lossStreak),
        ctx.limits.lossStreak < ctx.limits.stopAfterLosses,
        "gate",
      )
    )
      block("agent-loss-streak");
  }
  const edge = verdict.chance - price;
  const edgeOk = add(
    "edge over the price",
    `${NEWS_TRADER.minEdge.toFixed(2)}`,
    `${verdict.chance.toFixed(2)} − ${price.toFixed(3)} = ${edge.toFixed(3)}`,
    edge >= NEWS_TRADER.minEdge,
    "gate",
  );

  if (blocked) return { outcome: "blocked", condition: blocked, checks, call, why: verdict.why };
  if (!edgeOk)
    return {
      outcome: "hold",
      condition: null,
      checks,
      call,
      why: `Edge ${edge.toFixed(3)} under ${NEWS_TRADER.minEdge}: ${verdict.why}`.slice(0, 200),
    };
  if (ctx.agent.autonomy === "watch")
    return { outcome: "hold", condition: "agent-watch-only", checks, call, why: verdict.why };
  if (ctx.agent.autonomy === "ask")
    return { outcome: "asked", condition: null, checks, call, why: verdict.why };
  // On its own, but above the owner's "ask me first above" line: this one call waits for the owner.
  if (
    ctx.limits.askAboveUsd !== null &&
    !add(
      "ask me first above",
      money(ctx.limits.askAboveUsd),
      money(stake),
      stake <= ctx.limits.askAboveUsd,
      "gate",
    )
  )
    return { outcome: "asked", condition: "agent-ask-above", checks, call, why: verdict.why };
  return { outcome: "act", condition: null, checks, call, why: verdict.why };
}
