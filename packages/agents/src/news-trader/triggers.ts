import { type Asset, NEWS_TRADER } from "@kakehiki/core";
import type { Headline } from "../news/rss";
import type { AssetView, NewsTraderInputs, Trigger } from "./context";

/** What the agent remembers between checks, so the same headline or move never triggers twice. */
export interface TriggerState {
  /** Headline ids it has already decided on. */
  seenHeadlines: string[];
  /** Each asset's price at its last decision. */
  priceAtDecision: Partial<Record<Asset, number>>;
}

/**
 * Code first (flows/agents.md §2): a check that finds nothing new and nothing moved never reaches the model and is
 * not written to Hedera (a quiet check, folded on the Decisions tab). New, fresh headlines on its assets and moves
 * past its threshold since its last decision are the triggers.
 */
export function findTriggers(
  nowMs: number,
  inputs: NewsTraderInputs,
  assets: AssetView[],
  headlines: Headline[],
  state: TriggerState,
): { triggers: Trigger[]; fresh: Headline[] } {
  const seen = new Set(state.seenHeadlines);
  const freshSince = nowMs - NEWS_TRADER.freshMinutes * 60_000;
  const fresh = headlines.filter(
    (h) =>
      h.publishedMs >= freshSince &&
      h.publishedMs <= nowMs + 60_000 &&
      (inputs.sources.includes(h.source) || (inputs.feeds ?? []).some((f) => h.source === `feed:${f}`)) &&
      h.assets.some((a) => inputs.assets.includes(a)),
  );
  const triggers: Trigger[] = [];
  for (const h of fresh) {
    if (seen.has(h.id)) continue;
    const asset = h.assets.find((a) => inputs.assets.includes(a));
    if (asset) triggers.push({ kind: "headline", asset, headlineId: h.id });
  }
  for (const view of assets) {
    if (!inputs.assets.includes(view.asset)) continue;
    const before = state.priceAtDecision[view.asset];
    if (before === undefined) continue;
    const bps = ((view.price - before) / before) * 10_000;
    if (Math.abs(bps) >= inputs.moveBps)
      triggers.push({ kind: "move", asset: view.asset, bps: Math.round(bps) });
  }
  return { triggers, fresh: fresh.slice(0, NEWS_TRADER.headlinesShown) };
}
