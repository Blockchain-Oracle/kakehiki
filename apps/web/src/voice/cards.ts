"use client";

import { VOICE_COPY as V } from "@/copy/voice";
import type { VoiceCard } from "@/server/voice/turn";
import { liveCall, post } from "./call";
import { voice } from "./store";

/**
 * A voice card's life after it's shown (flows/voice.md "Writes become cards"): Confirm hands off to the screen's own
 * flow (the ticket, the borrow modal, the agent's page, the proposal), and the flow that finishes the action reports
 * here, so the card becomes the result. Another tab finishing the same kind of action turns a waiting card into
 * "Confirmed on your other tab".
 */

const CHANNEL = "kakehiki-voice";
type Message = { kind: VoiceCard["kind"]; cardId: string | null; state: VoiceCard["state"] };

function settle(
  card: VoiceCard,
  state: VoiceCard["state"],
  result: string | null,
  href: string | null,
): void {
  if (card.state !== "waiting") return;
  voice.updateCard({ ...card, state, result, href });
  const live = liveCall();
  if (live) void post(live, { action: "card", cardId: card.id, state, result, href }).catch(() => {});
}

/** The card this page was opened for, from its `card` parameter. */
export function cardFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const id = new URLSearchParams(window.location.search).get("card");
  return id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
}

/**
 * A flow finished an action voice can ask for (a call, a repay, a signature…). The card it was opened for, or else
 * the newest waiting card of that kind, becomes the result; other tabs hear of it.
 */
export function voiceActionDone(
  kind: VoiceCard["kind"],
  outcome: { state?: VoiceCard["state"]; result?: string | null; href?: string | null } = {},
): void {
  const state = outcome.state ?? "done";
  const cardId = cardFromUrl();
  const cards = voice.cards();
  const card =
    (cardId ? cards.find((c) => c.id === cardId) : undefined) ??
    [...cards].reverse().find((c) => c.kind === kind && c.state === "waiting");
  if (card)
    settle(
      card,
      state,
      outcome.result ?? (state === "done" ? V.cards.done : V.cards.failed),
      outcome.href ?? null,
    );
  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ kind, cardId, state } satisfies Message);
    channel.close();
  }
}

/** Waiting cards here that another tab just did. */
export function listenOtherTabs(): () => void {
  if (!("BroadcastChannel" in window)) return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (m: MessageEvent<Message>) => {
    if (m.data?.state !== "done") return;
    for (const card of voice.cards())
      if (card.state === "waiting" && (card.id === m.data.cardId || card.kind === m.data.kind))
        settle(card, "done", V.cards.otherTab, null);
  };
  return () => channel.close();
}

/** A network switch cancels every waiting card (nothing was sent); says whether there was one. */
export function cancelWaitingCards(network: string): boolean {
  let any = false;
  // Switching to Mainnet is itself a card; it settles once the switch lands (voice-root.tsx).
  for (const card of voice.cards())
    if (card.state === "waiting" && card.kind !== "mainnet") {
      any = true;
      settle(card, "cancelled", V.cards.networkCancelled(network), null);
    }
  return any;
}

export function dismissCard(card: VoiceCard): void {
  settle(card, "cancelled", V.cards.cancelled, null);
}

/** Runs a card's click-confirmed call (resume, autonomy, approve an ask) with the owner's own sign-in. */
export async function confirmByCall(card: VoiceCard, refused: (error: string) => string): Promise<void> {
  if (card.handoff.type !== "post") return;
  const res = await fetch(card.handoff.url, {
    method: card.handoff.method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(card.handoff.body),
  }).catch(() => null);
  const body = (await res?.json().catch(() => ({}))) as { error?: string; state?: string } | undefined;
  if (res?.ok) settle(card, "done", V.cards.done, null);
  else settle(card, "failed", refused(body?.error ?? "unavailable"), null);
}

/**
 * A card's link with its id, so the page it opens can report back to it: Confirm's, or Change's when it opens
 * somewhere else to edit (the hash, such as `#limits`, kept).
 */
export function hrefWithCard(card: VoiceCard, which: "confirm" | "change" = "confirm"): string | null {
  if (card.handoff.type !== "go") return null;
  const raw = which === "change" ? (card.handoff.change ?? card.handoff.href) : card.handoff.href;
  const url = new URL(raw, "https://kakehiki.invalid");
  url.searchParams.set("card", card.id);
  return `${url.pathname}${url.search}${url.hash}`;
}
