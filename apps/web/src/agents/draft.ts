"use client";

/**
 * The Create agent draft: one per network, kept in this browser (leaving and coming back resumes it), checked with the
 * same schema the API and the worker use (`agentDraftSchema`), so what the stepper accepts is what gets published.
 */
import {
  AGENT_RULES,
  type AgentDraft,
  agentDraftSchema,
  BORROW_RULES,
  CONDITIONS,
  GUARDIAN,
  NEWS_SOURCES,
  NEWS_TRADER,
  type Network,
  ORDER_MANAGER,
  SMART_DCA,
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
    dca: freshDca(),
    orders: freshOrders(),
    guardian: freshGuardian(),
    autonomy: "ask",
    limits: { perTradeUsd: 1, perDayUsd: 5, budgetUsd: 10, expiresDay: 0 },
    copiedFrom: null,
  };
}

/** A Smart DCA plan's starting values: $0.50 a day at 09:00 UTC, 0.5×–2× of it, skipping under $0.25. */
export function freshDca(): NonNullable<AgentDraft["dca"]> {
  return {
    baseUsd: SMART_DCA.defaultBaseUsd,
    minMul: SMART_DCA.defaultMinMul,
    maxMul: SMART_DCA.defaultMaxMul,
    period: "daily",
    atUtcHour: 9,
    floorUsd: SMART_DCA.defaultFloorUsd,
  };
}

/** The Order manager's starting values: a $1 buy 3% under HBAR's price, moved after a 2% drift, on the order vault. */
export function freshOrders(): NonNullable<AgentDraft["orders"]> {
  return {
    sides: ["buy"],
    sizeUsd: ORDER_MANAGER.defaultSizeUsd,
    buyBelowBps: ORDER_MANAGER.defaultBuyBelowBps,
    sellAboveBps: ORDER_MANAGER.defaultSellAboveBps,
    moveAfterBps: ORDER_MANAGER.defaultMoveAfterBps,
    hbarForSells: 0,
    venue: "order_vault",
  };
}

/** The Liquidation guardian's starting terms: act under 1.25, lift back to 1.50, whichever way lifts health more. */
export function freshGuardian(): NonNullable<AgentDraft["guardian"]> {
  return { trigger: BORROW_RULES.trigger, target: BORROW_RULES.target, source: "both", hbarForTopUps: 0 };
}

/**
 * The limits a Smart DCA or Order manager agent's record carries, from its plan or orders: the largest single buy or
 * order, the most in a day, and its budget. The contracts hold it to these (bounds, grant), not AgentPolicy.
 */
export function jobLimits(d: AgentDraft): AgentDraft["limits"] {
  if (d.kind === "smart_dca" && d.dca) {
    const perBuy = d.dca.baseUsd * d.dca.maxMul;
    const perDay = d.dca.period === "hourly" ? perBuy * 24 : perBuy;
    return { ...d.limits, perTradeUsd: round2(perBuy), perDayUsd: round2(Math.max(perDay, perBuy)) };
  }
  if (d.kind === "order_manager" && d.orders) {
    const perOrder = d.orders.sizeUsd;
    return {
      ...d.limits,
      perTradeUsd: round2(perOrder),
      perDayUsd: round2(perOrder * ORDER_MANAGER.maxOpen * 4),
    };
  }
  // A guardian's size per action and budget are its guard's; it has no day cap of its own beyond the budget.
  if (d.kind === "liquidation_guardian") return { ...d.limits, perDayUsd: d.limits.budgetUsd };
  // A Treasury agent's size per action is its most per proposal; its day cap and total are at least that.
  if (d.kind === "treasury" && d.treasury) {
    const per = d.treasury.maxMoveUsd;
    const perDayUsd = Math.max(d.limits.perDayUsd, per);
    return { ...d.limits, perTradeUsd: per, perDayUsd, budgetUsd: Math.max(d.limits.budgetUsd, perDayUsd) };
  }
  return d.limits;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

const keyOf = (net: Network) => `kk-agent-draft:${net}`;

function load(net: Network): DraftState | null {
  try {
    const raw = window.localStorage.getItem(keyOf(net));
    if (!raw) return null;
    const saved = JSON.parse(raw) as DraftState;
    // A draft saved by an older stepper is merged onto a fresh one, so a new field never breaks it.
    const fresh = freshDraft();
    return {
      ...saved,
      draft: {
        ...fresh,
        ...saved.draft,
        dca: saved.draft.dca ?? fresh.dca,
        orders: saved.draft.orders ?? fresh.orders,
        guardian: saved.draft.guardian ?? fresh.guardian,
      },
    };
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
  // A plan's or orders' field belongs to the step that shows it.
  const fields: Record<Step, string[]> = {
    kind: ["kind"],
    identity: ["name", "bio", "picture", "persona", "instructions"],
    inputs: [
      "inputs",
      "dca",
      "dca.baseUsd",
      "dca.period",
      "dca.atUtcHour",
      "orders",
      "orders.sides",
      "orders.buyBelowBps",
      "orders.sellAboveBps",
      "orders.moveAfterBps",
      "orders.venue",
      "guardian",
      "guardian.trigger",
      "guardian.target",
      "guardian.source",
      "treasury",
      "treasury.account",
      "treasury.targetUsdcPct",
      "treasury.driftPct",
    ],
    limits: ["limits", "dca.minMul", "dca.maxMul", "dca.floorUsd", "orders.sizeUsd", "treasury.maxMoveUsd"],
    budget: ["limits", "orders.hbarForSells", "guardian.hbarForTopUps"],
    test: [],
    publish: ["autonomy"],
  };
  const keyOf = (path: PropertyKey[]) =>
    path.length > 1 &&
    (path[0] === "dca" || path[0] === "orders" || path[0] === "guardian" || path[0] === "treasury")
      ? `${String(path[0])}.${String(path[1])}`
      : String(path[0]);
  const issue = parsed.error.issues.find((i) => fields[step].includes(keyOf(i.path)));
  if (!issue) return null;
  if (issue.path[0] === "name")
    return `Names are ${AGENT_RULES.nameMin}–${AGENT_RULES.nameMax} letters or digits`;
  if (issue.message === "guardian-target-low")
    return `Lift it back to at least ${GUARDIAN.minGap.toFixed(2)} above the trigger`;
  if (issue.path[0] === "treasury" && issue.path.length === 1) return "Pick the treasury it proposes for";
  if (issue.message === "kind-treasury-autonomy") return CONDITIONS["kind-treasury-autonomy"].copy;
  if (issue.message === "orderbook-testnet")
    return "SaucerSwap has no order book on testnet: use the order vault";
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
