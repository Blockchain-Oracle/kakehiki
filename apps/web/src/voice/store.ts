"use client";

import { VOICE, type VoiceName } from "@kakehiki/core";
import { useSyncExternalStore } from "react";
import type { VoiceCard, VoiceLink } from "@/server/voice/turn";

/**
 * The voice panel's state, shared by the nav orb, "Talk to {name}" on an agent's home and the panel itself, so the
 * call and its conversation survive moving between pages (flows/voice.md "Where it lives").
 */

export type VoicePhase =
  | "idle"
  | "mic-blocked"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "ended"
  | "limit"
  | "error"
  | "unsupported";

export interface VoiceTurn {
  id: string;
  role: "user" | "assistant";
  text: string;
  surface: "voice" | "text";
  card?: VoiceCard;
  /** One quiet link under an answer, to where its subject lives. */
  link?: VoiceLink | null;
  /** A typed question that didn't send: Retry sends this again. */
  retry?: string;
  /** A refused question's fix, under its answer (the day's limit keeps its own fix where Start talking was). */
  fix?: { fix: string; fixCopy: string | null } | null;
}

export interface VoiceState {
  open: boolean;
  phase: VoicePhase;
  /** What the turn is doing, in words ("Checking your positions…"). */
  label: string | null;
  /** What GPT-Live is saying now, as it says it. */
  caption: string;
  /** What the mic hears now, before the turn settles. */
  hearing: string;
  turns: VoiceTurn[];
  muted: boolean;
  /** 0–1, the mic's level, for the orb. */
  level: number;
  usedS: number;
  limitS: number | null;
  stillThere: boolean;
  endReason: string | null;
  /** A refusal's fix for the panel's button, or the limit's. */
  fix: { fix: string; fixCopy: string | null } | null;
  error: string | null;
  /** The agent "Talk to {name}" opened it for, used as the one on screen. */
  agentId: string | null;
  /** A typed turn is on its way. */
  typing: boolean;
  /** "Talk to {name}" asks the panel to start a call as soon as it opens. */
  autostart: boolean;
}

const INITIAL: VoiceState = {
  open: false,
  phase: "idle",
  label: null,
  caption: "",
  hearing: "",
  turns: [],
  muted: false,
  level: 0,
  usedS: 0,
  limitS: null,
  stillThere: false,
  endReason: null,
  fix: null,
  error: null,
  agentId: null,
  typing: false,
  autostart: false,
};

let state: VoiceState = INITIAL;
const listeners = new Set<() => void>();

export const voice = {
  get: () => state,
  set(change: Partial<VoiceState> | ((s: VoiceState) => Partial<VoiceState>)) {
    const next = typeof change === "function" ? change(state) : change;
    state = { ...state, ...next };
    for (const l of listeners) l();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  removeTurn(id: string) {
    voice.set((s) => ({ turns: s.turns.filter((t) => t.id !== id) }));
  },
  addTurn(turn: VoiceTurn) {
    voice.set((s) => ({ turns: [...s.turns.filter((t) => t.id !== turn.id), turn].slice(-40) }));
  },
  /** A card changed (confirmed here, on another tab, or by the call): every turn showing it updates. */
  updateCard(card: VoiceCard) {
    voice.set((s) => ({ turns: s.turns.map((t) => (t.card?.id === card.id ? { ...t, card } : t)) }));
  },
  cards(): VoiceCard[] {
    return state.turns.flatMap((t) => (t.card ? [t.card] : []));
  },
};

export function useVoice(): VoiceState {
  return useSyncExternalStore(voice.subscribe, voice.get, () => INITIAL);
}

/** Settings → Voice: the voice it speaks with, and whether the mic starts off. Kept in this browser. */
const SETTINGS_KEY = "kakehiki-voice";
export interface VoiceSettings {
  voice: VoiceName;
  startMuted: boolean;
}
const DEFAULT_SETTINGS: VoiceSettings = { voice: VOICE.voices[0], startMuted: false };
let settings: VoiceSettings | null = null;
const settingsListeners = new Set<() => void>();

export const voiceSettings = {
  get(): VoiceSettings {
    if (settings) return settings;
    try {
      const raw = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<VoiceSettings>;
      settings = {
        voice: (VOICE.voices as readonly string[]).includes(raw.voice ?? "")
          ? (raw.voice as VoiceName)
          : DEFAULT_SETTINGS.voice,
        startMuted: raw.startMuted === true,
      };
    } catch {
      settings = DEFAULT_SETTINGS;
    }
    return settings;
  },
  set(change: Partial<VoiceSettings>) {
    settings = { ...voiceSettings.get(), ...change };
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // kept for this page only
    }
    for (const l of settingsListeners) l();
  },
  subscribe(listener: () => void) {
    settingsListeners.add(listener);
    return () => settingsListeners.delete(listener);
  },
};

export function useVoiceSettings(): VoiceSettings {
  return useSyncExternalStore(voiceSettings.subscribe, voiceSettings.get, () => DEFAULT_SETTINGS);
}

/** Whether this browser can hold a voice call at all (`voice-unsupported` otherwise). */
export function voiceSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "RTCPeerConnection" in window &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === "function"
  );
}
