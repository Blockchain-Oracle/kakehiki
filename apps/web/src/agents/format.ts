import { HOME } from "@/copy/agents";
import type { DecisionView } from "@/server/agents";

/** "12.4%" from 0.124; "–" when there is nothing to show yet. */
export const pct = (v: number | null, digits = 1) => (v === null ? "–" : `${(v * 100).toFixed(digits)}%`);

/** A decision in a few words: its side, market and size for a call, its action's name otherwise. */
export function decisionTitle(d: Pick<DecisionView, "action" | "market" | "size">): string {
  if (d.action === "call_up" || d.action === "call_down")
    return `${d.action === "call_up" ? "Up" : "Down"} · ${d.market ?? ""}${d.size ? ` · $${d.size}` : ""}`;
  return HOME.actions[d.action] ?? d.action.replaceAll("_", " ");
}

/** A record's own lower-case label ("health vs your trigger") as the page writes labels: its first letter capital. */
export const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
