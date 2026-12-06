import { HOME } from "@/copy/agents";
import { HOUSE } from "@/copy/web";
import type { DecisionView } from "@/server/agents";

/** "12.4%" from 0.124; "–" when there is nothing to show yet. */
export const pct = (v: number | null, digits = 1) => (v === null ? "–" : `${(v * 100).toFixed(digits)}%`);

/**
 * A decision in a few words: its side, market and size for a call; an agent's action, or the House's own (it records
 * through the same table), by name; never the raw code.
 */
export function decisionTitle(d: Pick<DecisionView, "action" | "market" | "size">): string {
  if (d.action === "call_up" || d.action === "call_down")
    return `${d.action === "call_up" ? "Up" : "Down"} · ${d.market ?? ""}${d.size ? ` · $${d.size}` : ""}`;
  return (
    HOME.actions[d.action] ??
    HOUSE.decisions.intents[d.action] ??
    HOUSE.decisions.actions[d.action] ??
    sentence(d.action.replaceAll("_", " "))
  );
}

const TONE = {
  act: "bg-success-secondary text-success",
  hold: "bg-surface3 text-neutral2",
  blocked: "bg-warning-secondary text-warning-ink",
  asked: "bg-accent2 text-accent1-ink",
} as const;

/** Execution states where an "act" sent nothing that landed. */
const DIDNT_LAND = new Set(["failed", "rejected", "expired", "cancelled"]);

/**
 * A decision's badge: its outcome, except an act whose transaction was refused, failed, expired or cancelled says so
 * ("Acted · refused") in the critical tone, so a badge never reads as done when the chain said no.
 */
export function decisionBadge(d: Pick<DecisionView, "outcome" | "executionState">): {
  label: string;
  tone: string;
} {
  if (d.outcome === "act" && d.executionState && DIDNT_LAND.has(d.executionState))
    return {
      label: HOME.decisions.actedBut(HOME.execution[d.executionState] ?? d.executionState),
      tone: "bg-critical-secondary text-critical",
    };
  return { label: HOME.decisions[d.outcome], tone: TONE[d.outcome] };
}

/** A record's own lower-case label ("health vs your trigger") as the page writes labels: its first letter capital. */
export const sentence = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * A reason as a summary shows it: without the headline-id asides older records wrote into it ("(IDs: none)"). The
 * decision's own page shows the record word for word.
 */
export const plainWhy = (why: string) =>
  why
    .replace(/\s*\((?:headline\s+)?ids?:[^)]*\)/gi, "")
    .replace(/\s+([.,;])/g, "$1")
    .trim();
