"use client";

/**
 * The Create agent draft: one per network, kept in this browser (leaving and coming back resumes it), checked with the
 * same schema the API and the worker use (`agentDraftSchema`), so what the stepper accepts is what gets published.
 */
import {
  AGENT_RULES,
  type AgentDraft,
  agentDraftSchema,
  NEWS_SOURCES,
  NEWS_TRADER,
  type Network,
} from "@kakehiki/core";
import { faceSeed } from "@kakehiki/core/faces";
import { useCallback, useEffect, useState } from "react";

export const STEPS = ["kind", "identity", "inputs", "limits", "budget", "test", "publish"] as const;
export type Step = (typeof STEPS)[number];

export interface DraftState {
  draft: AgentDraft;
  /** The furthest step reached; earlier ones show as collapsed summaries with Edit. */
  reached: number;
  /** The step open now. */
  at: number;
  /** The name of the agent it was copied from, for "Copied from {name}". */
  copiedName: string | null;
  /** The upload as the owner picked it (shown back to them), when the picture is an upload. */
  savedAt: number;
}

export function freshDraft(): AgentDraft {
  return {
    kind: "news_trader",
    name: "",
    bio: "",
    picture: { kind: "face", roll: 0 },
    persona: "careful",
    instructions: "",
    inputs: {
      assets: [...NEWS_TRADER.defaultAssets],
      cadences: [...NEWS_TRADER.defaultCadences],
      sources: NEWS_SOURCES.map((s) => s.id),
      moveBps: NEWS_TRADER.defaultMoveBps,
    },
    autonomy: "ask",
    limits: { perTradeUsd: 1, perDayUsd: 5, budgetUsd: 10, expiresDay: 0 },
    copiedFrom: null,
  };
}

const keyOf = (net: Network) => `kk-agent-draft:${net}`;

function load(net: Network): DraftState | null {
  try {
    const raw = window.localStorage.getItem(keyOf(net));
    if (!raw) return null;
    const saved = JSON.parse(raw) as DraftState;
    // A draft saved by an older stepper is merged onto a fresh one, so a new field never breaks it.
    return { ...saved, draft: { ...freshDraft(), ...saved.draft } };
  } catch {
    return null;
  }
}

/** The draft for `net`, saved on every change; `copy` (Copy on an agent) starts a new one from its fields. */
export function useDraft(net: Network, copy: { draft: Partial<AgentDraft>; name: string } | null) {
  const [state, setState] = useState<DraftState | null>(null);
  useEffect(() => {
    if (copy) {
      setState({
        draft: { ...freshDraft(), ...copy.draft, name: "", bio: "", picture: { kind: "face", roll: 0 } },
        reached: 1,
        at: 1,
        copiedName: copy.name,
        savedAt: Date.now(),
      });
      return;
    }
    setState(load(net) ?? { draft: freshDraft(), reached: 0, at: 0, copiedName: null, savedAt: Date.now() });
  }, [net, copy]);
  useEffect(() => {
    if (!state) return;
    try {
      window.localStorage.setItem(keyOf(net), JSON.stringify(state));
    } catch {
      // A full or blocked storage only loses the resume; the stepper still works.
    }
  }, [net, state]);
  const update = useCallback((patch: Partial<AgentDraft>) => {
    setState((now) => (now ? { ...now, draft: { ...now.draft, ...patch }, savedAt: Date.now() } : now));
  }, []);
  const go = useCallback((at: number) => {
    setState((now) => (now ? { ...now, at, reached: Math.max(now.reached, at) } : now));
  }, []);
  const reset = useCallback(() => {
    try {
      window.localStorage.removeItem(keyOf(net));
    } catch {}
    setState({ draft: freshDraft(), reached: 0, at: 0, copiedName: null, savedAt: Date.now() });
  }, [net]);
  return { state, update, go, reset };
}

/** What stops a step from being finished, in the order the owner meets it; null when it's complete. */
export function stepProblem(step: Step, draft: AgentDraft): string | null {
  const parsed = agentDraftSchema.safeParse(draft);
  if (parsed.success) return null;
  const fields: Record<Step, string[]> = {
    kind: ["kind"],
    identity: ["name", "bio", "picture", "persona", "instructions"],
    inputs: ["inputs"],
    limits: ["limits"],
    budget: ["limits"],
    test: [],
    publish: ["autonomy"],
  };
  const issue = parsed.error.issues.find((i) => fields[step].includes(String(i.path[0])));
  if (!issue) return null;
  if (issue.path[0] === "name")
    return `Names are ${AGENT_RULES.nameMin}–${AGENT_RULES.nameMax} letters or digits`;
  return issue.message;
}

export const faceUrl = (name: string, roll: number) =>
  `/api/face?seed=${encodeURIComponent(faceSeed(name.trim() || "agent", roll))}`;

/** Cuts a picked image to a 256 px square WebP (PNG where WebP can't be drawn) in the browser. */
export async function cutPicture(file: File): Promise<{ mime: "image/webp" | "image/png"; base64: string }> {
  const bitmap = await createImageBitmap(file);
  const size = AGENT_RULES.picturePx;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  const side = Math.min(bitmap.width, bitmap.height);
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );
  let url = canvas.toDataURL("image/webp", 0.86);
  let mime: "image/webp" | "image/png" = "image/webp";
  if (!url.startsWith("data:image/webp")) {
    url = canvas.toDataURL("image/png");
    mime = "image/png";
  }
  return { mime, base64: url.slice(url.indexOf(",") + 1) };
}
