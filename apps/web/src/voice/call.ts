"use client";

import { type Network, parseUtterance } from "@kakehiki/core";
import { VOICE_COPY as V, voiceLabel } from "@/copy/voice";
import type { CallEvent } from "@/server/voice/calls";
import type { VoiceCard, VoiceLink } from "@/server/voice/turn";
import { voice, voiceSettings, voiceSupported } from "./store";

/**
 * The browser side of a voice call (S07): the mic goes to GPT-Live over WebRTC, its voice comes back on an audio
 * element, and the call's own stream (SSE) from our server says what to show: labels, what was said back, cards,
 * actions and the end. The mic stays off until our server holds the call's sideband, so no word goes unanswered.
 */

export interface PageContext {
  net: Network;
  account: string | null;
  onScreen: string | null;
  hideAmounts: boolean;
}

/** What the panel lends the call: things only React-side code can do (switch network, refetch). */
export const voiceHandlers: {
  network: (net: Network) => void;
  refresh: () => void;
  cardShown: (card: VoiceCard) => void;
} = { network: () => {}, refresh: () => {}, cardShown: () => {} };

interface Session {
  pc: RTCPeerConnection;
  stream: MediaStream;
  track: MediaStreamTrack;
  audio: HTMLAudioElement;
  events: EventSource | null;
  meter: { ctx: AudioContext; raf: number } | null;
  callId: string | null;
  token: string | null;
  speakingTimer: number | undefined;
}

let session: Session | null = null;
const ICE_WAIT_MS = 1_500;

export function liveCall(): { callId: string; token: string } | null {
  return session?.callId && session.token ? { callId: session.callId, token: session.token } : null;
}

const newId = () => Math.random().toString(36).slice(2, 10);

/** The day's voice minutes for this person, with the graph's line and fix once they're used. */
export interface VoiceDay {
  usedS: number;
  limitS: number;
  copy?: string;
  fix?: string | null;
  fixCopy?: string | null;
}

export async function readVoiceDay(net: Network, account: string | null): Promise<VoiceDay | null> {
  const q = new URLSearchParams({ net, ...(account ? { account } : {}) });
  return fetch(`/api/voice?${q}`)
    .then((r) => (r.ok ? (r.json() as Promise<VoiceDay>) : null))
    .catch(() => null);
}

/** A used-up day as the panel's state: the line, and its fix where Start talking was. */
export function showVoiceDay(day: VoiceDay): boolean {
  if (day.usedS < day.limitS || !day.copy) return false;
  voice.set({
    usedS: day.usedS,
    limitS: day.limitS,
    phase: "limit",
    error: day.copy,
    fix: day.fix ? { fix: day.fix, fixCopy: day.fixCopy ?? null } : null,
  });
  return true;
}

export async function startVoice(ctx: PageContext): Promise<void> {
  if (!voiceSupported()) {
    voice.set({ open: true, phase: "unsupported" });
    return;
  }
  if (session) return;
  // A used-up day says so before the browser asks for the microphone ("Talk to {name}" starts on open).
  const day = await readVoiceDay(ctx.net, ctx.account);
  if (session) return;
  if (day && showVoiceDay(day)) {
    voice.set({ open: true });
    return;
  }
  voice.set({
    open: true,
    phase: "connecting",
    label: null,
    caption: "",
    hearing: "",
    error: null,
    endReason: null,
    fix: null,
    stillThere: false,
  });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (error) {
    const name = (error as DOMException).name;
    voice.set({ phase: name === "NotAllowedError" || name === "SecurityError" ? "mic-blocked" : "error" });
    return;
  }
  const track = stream.getAudioTracks()[0];
  if (!track) {
    for (const t of stream.getTracks()) t.stop();
    voice.set({ phase: "mic-blocked" });
    return;
  }
  // Silent until the server says it's listening.
  track.enabled = false;
  const pc = new RTCPeerConnection();
  const audio = new Audio();
  audio.autoplay = true;
  pc.ontrack = (e) => {
    audio.srcObject = e.streams[0] ?? new MediaStream([e.track]);
    void audio.play().catch(() => {});
  };
  pc.addTrack(track, stream);
  const s: Session = {
    pc,
    stream,
    track,
    audio,
    events: null,
    meter: null,
    callId: null,
    token: null,
    speakingTimer: undefined,
  };
  session = s;
  const channel = pc.createDataChannel("oai-events");
  channel.onmessage = (m) => onLive(s, m.data);
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed") void stopVoice("error");
  };

  try {
    await pc.setLocalDescription(await pc.createOffer());
    await iceGathered(pc);
    const res = await fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sdp: pc.localDescription?.sdp,
        net: ctx.net,
        account: ctx.account,
        onScreen: ctx.onScreen,
        hideAmounts: ctx.hideAmounts,
        voice: voiceSettings.get().voice,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      copy?: string;
      fix?: string | null;
      fixCopy?: string | null;
      callId?: string;
      token?: string;
      sdp?: string;
      usedS?: number;
      limitS?: number;
    };
    if (session !== s) return;
    if (res.status === 429 && body.error === "voice-daily") {
      cleanup(s);
      voice.set({
        phase: "limit",
        error: body.copy ?? null,
        fix: body.fix ? { fix: body.fix, fixCopy: body.fixCopy ?? null } : null,
        usedS: body.usedS ?? 0,
        limitS: body.limitS ?? null,
      });
      return;
    }
    if (!res.ok || !body.sdp || !body.callId || !body.token)
      throw new Error(body.error ?? `HTTP ${res.status}`);
    s.callId = body.callId;
    s.token = body.token;
    voice.set({ usedS: body.usedS ?? 0, limitS: body.limitS ?? null });
    await pc.setRemoteDescription({ type: "answer", sdp: body.sdp });
    listen(s);
    meter(s);
  } catch (error) {
    console.error("voice start", error);
    if (session === s) {
      cleanup(s);
      voice.set({ phase: "error" });
    }
  }
}

function iceGathered(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    };
    const check = () => pc.iceGatheringState === "complete" && done();
    pc.addEventListener("icegatheringstatechange", check);
    setTimeout(done, ICE_WAIT_MS);
  });
}

/** GPT-Live's own events on the data channel: what it hears and what it says, word by word. */
function onLive(s: Session, data: unknown): void {
  if (session !== s || typeof data !== "string") return;
  let event: { type?: string; delta?: string };
  try {
    event = JSON.parse(data);
  } catch {
    return;
  }
  if (event.type === "session.input_transcript.delta" && event.delta) {
    voice.set((v) => ({
      hearing: `${v.hearing}${event.delta}`,
      phase: v.phase === "speaking" ? v.phase : "listening",
      stillThere: false,
    }));
  } else if (event.type === "session.output_transcript.delta" && event.delta) {
    voice.set((v) => ({
      caption: `${v.phase === "speaking" ? v.caption : ""}${event.delta}`,
      phase: "speaking",
    }));
    window.clearTimeout(s.speakingTimer);
    s.speakingTimer = window.setTimeout(() => {
      if (session === s && voice.get().phase === "speaking") voice.set({ phase: "listening" });
    }, 1_400);
  } else if (event.type === "session.closed") {
    void stopVoice(null);
  }
}

/** Our server's stream for this call. */
function listen(s: Session): void {
  const es = new EventSource(`/api/voice/${s.callId}/events?t=${encodeURIComponent(s.token ?? "")}`);
  s.events = es;
  const on = <T extends CallEvent["type"]>(type: T, fn: (e: Extract<CallEvent, { type: T }>) => void) =>
    es.addEventListener(type, (m) => {
      if (session !== s) return;
      try {
        fn(JSON.parse((m as MessageEvent).data));
      } catch {}
    });
  on("ready", () => {
    s.track.enabled = !voiceSettings.get().startMuted;
    voice.set({ phase: "listening", muted: !s.track.enabled });
  });
  on("heard", (e) => {
    voice.addTurn({ id: `u-${e.turnId}`, role: "user", text: e.text, surface: "voice" });
    voice.set({ hearing: "" });
  });
  on("label", (e) => voice.set({ phase: "thinking", label: e.text }));
  on("said", (e) => {
    // A turn whose card says it all writes nothing: the card is the answer on screen.
    if (e.text)
      voice.addTurn({ id: `a-${e.turnId}`, role: "assistant", text: e.text, surface: "voice", link: e.link });
    voice.set({ label: null });
  });
  on("card", (e) => showCard(e.card));
  on("client", (e) =>
    e.action.type === "network" ? voiceHandlers.network(e.action.net) : voiceHandlers.refresh(),
  );
  on("fix", (e) => voice.set({ fix: { fix: e.fix, fixCopy: e.fixCopy } }));
  on("still-there", () => voice.set({ stillThere: true }));
  on("minutes", (e) => voice.set({ usedS: e.usedS, limitS: e.limitS }));
  on("ended", (e) => {
    cleanup(s);
    const limit = e.reason === "limit";
    voice.set({
      phase: limit ? "limit" : "ended",
      endReason: e.reason,
      label: null,
      level: 0,
      ...(limit && e.copy
        ? { error: e.copy, fix: e.fix ? { fix: e.fix, fixCopy: e.fixCopy ?? null } : null }
        : {}),
    });
  });
}

/** A card from a spoken or typed turn: added to the conversation once, updated in place after. */
export function showCard(card: VoiceCard): void {
  const exists = voice.cards().some((c) => c.id === card.id);
  if (exists) voice.updateCard(card);
  else {
    voice.addTurn({ id: `c-${card.id}`, role: "assistant", text: "", surface: "voice", card });
    voiceHandlers.cardShown(card);
  }
}

function meter(s: Session): void {
  try {
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(s.stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let last = 0;
    const tick = (t: number) => {
      if (session !== s) return;
      if (t - last > 80) {
        last = t;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const v of data) sum += ((v - 128) / 128) ** 2;
        const level = s.track.enabled ? Math.min(1, Math.sqrt(sum / data.length) * 4) : 0;
        if (Math.abs(level - voice.get().level) > 0.03) voice.set({ level });
      }
      if (s.meter) s.meter.raf = requestAnimationFrame(tick);
    };
    s.meter = { ctx, raf: requestAnimationFrame(tick) };
  } catch {
    // The orb stays still; the call works without a meter.
  }
}

function cleanup(s: Session): void {
  if (session === s) session = null;
  window.clearTimeout(s.speakingTimer);
  s.events?.close();
  if (s.meter) {
    cancelAnimationFrame(s.meter.raf);
    void s.meter.ctx.close().catch(() => {});
  }
  for (const t of s.stream.getTracks()) t.stop();
  try {
    s.pc.close();
  } catch {}
  s.audio.srcObject = null;
}

/** Hang up (or the call ended on its own): tells the server, stops the mic and the speaker. */
export async function stopVoice(reason: "hangup" | "error" | "network" | null = "hangup"): Promise<void> {
  const s = session;
  if (!s) return;
  const live = liveCall();
  cleanup(s);
  voice.set({ phase: "ended", endReason: reason ?? "hangup", label: null, level: 0, hearing: "" });
  if (live && reason) await post(live, { action: "end", reason }).catch(() => {});
}

export function setMuted(muted: boolean): void {
  if (!session) return;
  session.track.enabled = !muted;
  voice.set({ muted, level: muted ? 0 : voice.get().level });
}

export async function post(live: { callId: string; token: string }, body: Record<string, unknown>) {
  return fetch(`/api/voice/${live.callId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-voice-token": live.token },
    body: JSON.stringify(body),
  });
}

/** A typed turn: the same reading and answers, joined to the live call's conversation when there is one. */
export async function sendText(text: string, ctx: PageContext): Promise<void> {
  const id = newId();
  voice.addTurn({ id: `u-${id}`, role: "user", text, surface: "text" });
  // The tool in words while it works, read here the way the server will read it.
  // A turn's own fix goes with it; the day's limit keeps its fix (it stands in for Start talking).
  const atLimit = voice.get().phase === "limit";
  voice.set({
    typing: true,
    label: voiceLabel(parseUtterance(text, [])),
    ...(atLimit ? {} : { fix: null }),
  });
  const live = liveCall();
  try {
    const history = voice
      .get()
      .turns.filter((t) => t.text && !t.retry)
      .slice(-8)
      .map((t) => ({ role: t.role, text: t.text }));
    const res = await fetch("/api/voice/text", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(live ? { "x-voice-token": live.token } : {}) },
      body: JSON.stringify({ text, ...ctx, history, callId: live?.callId ?? null }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      say?: string;
      show?: string | null;
      link?: VoiceLink | null;
      card?: VoiceCard | null;
      client?: { type: "network"; net: Network } | { type: "refresh" } | null;
      fix?: string | null;
      fixCopy?: string | null;
    };
    if (!res.ok || !body.say) {
      voice.addTurn({
        id: `a-${id}`,
        role: "assistant",
        text: V.errors[body.error ?? "voice-down"] ?? V.errors["voice-down"] ?? "",
        surface: "text",
      });
      return;
    }
    const written = body.show ?? body.say;
    if (written)
      voice.addTurn({
        id: `a-${id}`,
        role: "assistant",
        text: written,
        surface: "text",
        link: body.link ?? null,
        // A refusal's fix sits under its own answer, so it never takes the limit's place.
        fix: body.fix ? { fix: body.fix, fixCopy: body.fixCopy ?? null } : null,
      });
    if (body.card) showCard(body.card);
    if (body.client) {
      if (body.client.type === "network") voiceHandlers.network(body.client.net);
      else voiceHandlers.refresh();
    }
  } catch {
    // Offline or the connection dropped: say so under the question, with Retry.
    voice.addTurn({ id: `a-${id}`, role: "assistant", text: V.offline, surface: "text", retry: text });
  } finally {
    voice.set({ typing: false, label: null });
  }
}

/** Retry on a question that didn't send: the question and its failure go, and it is sent again. */
export function retryText(turnId: string, ctx: PageContext): void {
  const turn = voice.get().turns.find((t) => t.id === turnId);
  if (!turn?.retry) return;
  voice.removeTurn(turnId);
  voice.removeTurn(turnId.replace(/^a-/, "u-"));
  void sendText(turn.retry, ctx);
}
