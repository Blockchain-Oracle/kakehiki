import { randomBytes, timingSafeEqual } from "node:crypto";
import type { ChatTurn } from "@kakehiki/agents/talk";
import {
  condition,
  hoursToNextUtcDay,
  type Network,
  readbackMismatch,
  VOICE,
  type VoiceName,
} from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { eq, sql } from "drizzle-orm";
import OpenAI from "openai";
import { SidebandWS } from "openai/resources/live/sideband/ws";
import { VOICE_COPY as V } from "@/copy/voice";
import { db } from "../db";
import { planTurn, runTurn, type TurnResult, type VoiceCard, type VoiceLink } from "./turn";
import type { VoiceWho } from "./who";

/**
 * Live voice calls held by this web process (S07): the browser talks to GPT-Live over WebRTC; this process holds the
 * call's sideband, answers each delegation with a turn (turn.ts), and tells the page what to show over its own
 * stream (SSE). Calls live on `globalThis` so the session route, the stream and the turn routes share them across
 * Next's module copies. A restart loses them: `closeOrphans` closes their rows at the last checkpoint.
 */

export type CallEvent =
  | { type: "ready" }
  | { type: "label"; text: string }
  /** What the conversation writes for a turn ("" when its card says it all), with its link. */
  | { type: "said"; text: string; turnId: string; link: VoiceLink | null }
  | { type: "heard"; text: string; turnId: string }
  | { type: "card"; card: VoiceCard }
  | { type: "client"; action: NonNullable<TurnResult["client"]> }
  | { type: "fix"; fix: string; fixCopy: string | null }
  | { type: "still-there" }
  | { type: "minutes"; usedS: number; limitS: number }
  /** At the day's limit it carries the limit's words and fix, as the start route's refusal does. */
  | { type: "ended"; reason: string; copy?: string; fix?: string | null; fixCopy?: string | null };

interface Fragment {
  text: string;
  endMs: number;
}

export interface LiveCall {
  id: string;
  token: string;
  sessionId: string;
  who: VoiceWho;
  onScreen: string | null;
  hideAmounts: boolean;
  startedMs: number;
  /** Seconds this call may run: the day's allowance left, at most `VOICE.maxCallS`. */
  allowS: number;
  usedBeforeS: number;
  limitS: number;
  sideband: SidebandWS | null;
  ready: boolean;
  listeners: Set<(e: CallEvent) => void>;
  backlog: CallEvent[];
  fragments: Fragment[];
  lastHeardMs: number;
  lastActivityMs: number;
  askedStillThere: boolean;
  seenEvents: Set<string>;
  seenDelegations: Set<string>;
  queue: Promise<void>;
  busy: boolean;
  history: ChatTurn[];
  cards: Map<string, VoiceCard>;
  ended: string | null;
  timer: NodeJS.Timeout | null;
  /** The answer being spoken and what has been heard of it, for the readback guard. */
  guard: { say: string; spoken: string; lastMs: number; corrected: boolean } | null;
}

const g = globalThis as unknown as { __kkVoice?: Map<string, LiveCall>; __kkOpenAI?: OpenAI };
export const calls = (): Map<string, LiveCall> => {
  if (!g.__kkVoice) g.__kkVoice = new Map();
  return g.__kkVoice;
};
const openai = () => {
  if (!g.__kkOpenAI) g.__kkOpenAI = new OpenAI();
  return g.__kkOpenAI;
};

/** How long a fresh utterance may keep growing before its turn runs, and the most a turn waits for words. */
const SETTLE_MS = 350;
const SETTLE_MAX_MS = 1_400;
const TICK_MS = 5_000;
const BACKLOG = 60;
/** After a turn's answer stops arriving for this long, what was heard of it is checked against what was sent. */
const GUARD_QUIET_MS = 900;

export const SPEAKING_PROMPT = `You are Kakehiki's voice. Kakehiki is a market of 5- and 15-minute crypto price rounds (BTC, ETH, HBAR) and AI agents on Hedera.
Be brief: one or two short sentences, friendly and plain.
For anything about prices, balances, calls, loans, guardians, treasuries or agents, and for any request to do something, delegate to the backend and say what it returns. Never guess or work out a number yourself; say numbers exactly as the backend writes them.
You can't trade, repay, sign or change anything yourself. When the backend says it's on screen, tell them to press Confirm.
If they speak another language, answer in that language. Don't read out long IDs or addresses.`;

export function tokenOk(call: LiveCall, token: string | null): boolean {
  if (!token) return false;
  const a = Buffer.from(call.token);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

function emit(call: LiveCall, event: CallEvent): void {
  call.backlog.push(event);
  if (call.backlog.length > BACKLOG) call.backlog.shift();
  for (const listener of call.listeners) listener(event);
}

export function subscribe(call: LiveCall, listener: (e: CallEvent) => void): () => void {
  call.listeners.add(listener);
  return () => call.listeners.delete(listener);
}

/** One open call per person: a new one from another tab ends the old. */
export function liveCallsOf(who: VoiceWho): LiveCall[] {
  return [...calls().values()].filter(
    (c) =>
      !c.ended &&
      (who.account
        ? c.who.account?.accountId === who.account.accountId && c.who.net === who.net
        : !c.who.account && c.who.ipHash === who.ipHash),
  );
}

/** Creates the Live session for the browser's SDP offer; returns its answer. The sideband attaches without blocking. */
export async function startCall(input: {
  sdp: string;
  who: VoiceWho;
  onScreen: string | null;
  hideAmounts: boolean;
  voice: VoiceName;
  usedS: number;
  limitS: number;
}): Promise<{ call: LiveCall; sdp: string }> {
  for (const old of liveCallsOf(input.who)) await endCall(old, "replaced");
  const created = await openai().live.create({
    session: {
      model: VOICE.model,
      instructions: SPEAKING_PROMPT,
      audio: { output: { voice: input.voice } },
      delegation: { type: "client", acknowledgement_delay_ms: VOICE.ackDelayMs },
      client: {
        data_channel: {
          allowed_client_events: [],
          allowed_server_events: [
            { type: "session.started" },
            { type: "session.input_transcript.delta" },
            { type: "session.output_transcript.delta" },
            { type: "session.closed" },
            { type: "error" },
          ],
        },
      },
      safety_identifier: (input.who.account?.accountId ?? input.who.ipHash).slice(0, 64),
    },
    transport: { type: "webrtc", sdp: input.sdp },
  });
  const allowS = Math.max(0, Math.min(VOICE.maxCallS, input.limitS - input.usedS));
  const [row] = await db()
    .insert(schema.voiceCalls)
    .values({
      net: input.who.net,
      sessionId: created.session.id,
      account: input.who.account?.accountId ?? null,
      who: input.who.who,
      ipHash: input.who.ipHash,
    })
    .returning({ id: schema.voiceCalls.id });
  if (!row) throw new Error("voice call row");
  const now = Date.now();
  const call: LiveCall = {
    id: row.id,
    token: randomBytes(24).toString("base64url"),
    sessionId: created.session.id,
    who: input.who,
    onScreen: input.onScreen,
    hideAmounts: input.hideAmounts,
    startedMs: now,
    allowS,
    usedBeforeS: input.usedS,
    limitS: input.limitS,
    sideband: null,
    ready: false,
    listeners: new Set(),
    backlog: [],
    fragments: [],
    lastHeardMs: 0,
    lastActivityMs: now,
    askedStillThere: false,
    seenEvents: new Set(),
    seenDelegations: new Set(),
    queue: Promise.resolve(),
    busy: false,
    history: [],
    cards: new Map(),
    ended: null,
    timer: null,
    guard: null,
  };
  calls().set(call.id, call);
  attach(call, 0);
  call.timer = setInterval(() => void tick(call), TICK_MS);
  call.timer.unref?.();
  return { call, sdp: created.transport.sdp };
}

/** The sideband: transcripts and delegations in, answers out. Retried a few times if it attaches before the browser. */
function attach(call: LiveCall, attempt: number): void {
  if (call.ended) return;
  const ws = new SidebandWS(
    openai(),
    { session_id: call.sessionId },
    { reconnect: { onReconnecting: () => {}, maxRetries: 3 } },
  );
  call.sideband = ws;
  ws.socket.on("open", () => {
    call.ready = true;
    emit(call, { type: "ready" });
  });
  ws.on("event", (event) => {
    if ("event_id" in event && typeof event.event_id === "string") {
      if (call.seenEvents.has(event.event_id)) return;
      call.seenEvents.add(event.event_id);
      if (call.seenEvents.size > 2_000) call.seenEvents.clear();
    }
    switch (event.type) {
      case "session.input_transcript.delta":
        call.fragments.push({ text: event.delta, endMs: event.end_ms });
        call.lastHeardMs = Date.now();
        call.lastActivityMs = Date.now();
        call.askedStillThere = false;
        break;
      case "session.output_transcript.delta":
        call.lastActivityMs = Date.now();
        if (call.guard) {
          call.guard.spoken += event.delta;
          call.guard.lastMs = Date.now();
        }
        break;
      case "session.delegation.created":
        if (call.seenDelegations.has(event.delegation.id)) return;
        call.seenDelegations.add(event.delegation.id);
        void delegated(call, event.delegation.id);
        break;
      case "session.closed":
        void endCall(call, call.ended ?? "hangup", false);
        break;
      case "error":
        console.error("voice sideband", call.id, JSON.stringify(event).slice(0, 400));
        break;
    }
  });
  ws.on("error", (error) => {
    console.error("voice sideband socket", call.id, error.message);
    if (!call.ready && attempt < 4) {
      setTimeout(() => attach(call, attempt + 1), 400 * (attempt + 1)).unref?.();
    }
  });
}

function send(call: LiveCall, event: Parameters<SidebandWS["send"]>[0]): void {
  try {
    call.sideband?.send(event);
  } catch (error) {
    console.error("voice send", call.id, (error as Error).message);
  }
}

/** Waits for the utterance to stop growing (bounded), then takes every word heard since the last turn. */
async function settled(call: LiveCall): Promise<string> {
  const started = Date.now();
  while (Date.now() - started < SETTLE_MAX_MS) {
    const quietFor = Date.now() - call.lastHeardMs;
    if (call.fragments.length > 0 && quietFor >= SETTLE_MS) break;
    await new Promise((r) => setTimeout(r, 80));
  }
  const text = call.fragments
    .map((f) => f.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  call.fragments = [];
  return text;
}

/** A delegation: one turn, in order with every other turn of this call. */
async function delegated(call: LiveCall, delegationId: string): Promise<void> {
  // A delegation that arrives while a turn runs and brings no new words joins that turn's answer.
  if (call.busy && call.fragments.length === 0) {
    send(call, {
      type: "session.thinking.append",
      delegation_id: delegationId,
      content: "Same request as the one being answered; wait for its result and don't repeat it.",
    });
    return;
  }
  call.queue = call.queue.then(async () => {
    if (call.ended) return;
    call.busy = true;
    try {
      const said = await settled(call);
      if (!said) {
        send(call, {
          type: "session.commentary.append",
          delegation_id: delegationId,
          content: V.said.notCaught,
        });
        return;
      }
      await turn(call, said, delegationId);
    } catch (error) {
      console.error("voice turn", call.id, error);
      send(call, {
        type: "session.commentary.append",
        delegation_id: delegationId,
        content: V.said.failed,
      });
    } finally {
      call.busy = false;
    }
  });
  await call.queue;
}

async function turn(call: LiveCall, said: string, delegationId: string): Promise<void> {
  const turnId = randomBytes(6).toString("hex");
  emit(call, { type: "heard", text: said, turnId });
  const { intent, label } = await planTurn(said, call.who);
  emit(call, { type: "label", text: label });
  const result = await runTurn(said, intent, {
    who: call.who,
    onScreen: call.onScreen,
    hideAmounts: call.hideAmounts,
    history: call.history.slice(-6),
  });
  call.guard = { say: result.say, spoken: "", lastMs: Date.now(), corrected: false };
  send(call, {
    type: "session.commentary.append",
    delegation_id: delegationId,
    content: result.say,
  });
  emit(call, { type: "said", text: result.show ?? result.say, turnId, link: result.link });
  if (result.card) {
    call.cards.set(result.card.id, result.card);
    emit(call, { type: "card", card: result.card });
  }
  if (result.client) emit(call, { type: "client", action: result.client });
  if (result.fix) emit(call, { type: "fix", fix: result.fix, fixCopy: result.fixCopy });
  call.history.push({ role: "user", text: said }, { role: "assistant", text: result.say });
  if (call.history.length > 12) call.history.splice(0, call.history.length - 12);
  await keep(call.who, call.id, "voice", said, result);
}

/** Keeps both sides of a turn with the account (deleted by Forget me); visitors' turns aren't kept. */
export async function keep(
  who: VoiceWho,
  callId: string | null,
  surface: "voice" | "text",
  said: string,
  result: TurnResult,
): Promise<void> {
  if (!who.account) return;
  await db()
    .insert(schema.voiceTurns)
    .values([
      {
        net: who.net,
        account: who.account.accountId,
        callId,
        role: "user",
        surface,
        text: said.slice(0, 600),
      },
      {
        net: who.net,
        account: who.account.accountId,
        callId,
        role: "assistant",
        surface,
        text: result.say.slice(0, 1200),
        detail: { ...result.detail, card: result.card ?? undefined },
      },
    ])
    .catch((error) => console.error("voice keep", error));
}

/** The readback guard: once an answer has been spoken, any number it got wrong is corrected once. */
function guardCheck(call: LiveCall): void {
  const g = call.guard;
  if (!g || g.corrected || !g.spoken || Date.now() - g.lastMs < GUARD_QUIET_MS) return;
  const wrong = readbackMismatch(g.spoken, g.say);
  call.guard = null;
  if (!wrong) return;
  g.corrected = true;
  send(call, {
    type: "session.instructions.append",
    delegation_id: null,
    content: "Say every number exactly as the backend writes it; never round, convert or work one out.",
  });
  send(call, {
    type: "session.commentary.append",
    delegation_id: null,
    content: `Correction: it's ${wrong.fact}, not ${wrong.said}. ${g.say}`,
  });
}

/** Every few seconds: the minutes checkpoint, the day's and the call's limits, silence, and the readback guard. */
async function tick(call: LiveCall): Promise<void> {
  if (call.ended) return;
  guardCheck(call);
  const seconds = Math.floor((Date.now() - call.startedMs) / 1000);
  await db()
    .update(schema.voiceCalls)
    .set({ seconds })
    .where(eq(schema.voiceCalls.id, call.id))
    .catch(() => {});
  emit(call, { type: "minutes", usedS: call.usedBeforeS + seconds, limitS: call.limitS });
  if (seconds >= call.allowS) {
    await endCall(call, call.allowS < VOICE.maxCallS ? "limit" : "max");
    return;
  }
  const quietS = (Date.now() - call.lastActivityMs) / 1000;
  if (!call.busy && !call.askedStillThere && quietS >= VOICE.silenceAskS) {
    call.askedStillThere = true;
    emit(call, { type: "still-there" });
    send(call, {
      type: "session.commentary.append",
      delegation_id: null,
      content: V.said.stillThere,
    });
  } else if (call.askedStillThere && quietS >= VOICE.silenceAskS + VOICE.silenceEndS) {
    await endCall(call, "silence");
  }
}

/** The person said "I'm here", or tapped it: the silence clock starts again. */
export function nudge(call: LiveCall): void {
  call.lastActivityMs = Date.now();
  call.askedStillThere = false;
}

/**
 * The page moved: the agent on screen and Hide amounts follow it, and so do the network and account (only to an
 * account this browser proved when the call started; anything else reads as a visitor's).
 */
export function setPage(
  call: LiveCall,
  page: { onScreen: string | null; hideAmounts: boolean; net: Network; account: string | null },
): void {
  call.onScreen = page.onScreen;
  call.hideAmounts = page.hideAmounts;
  const proven = call.who.owners.find((o) => o.net === page.net && o.accountId === page.account) ?? null;
  const sameReader = call.who.reader?.net === page.net && call.who.reader?.accountId === page.account;
  call.who = {
    ...call.who,
    net: page.net,
    account: proven,
    reader: proven ?? (sameReader ? call.who.reader : null),
  };
}

/** A card's outcome from the page (Confirm ran, or it was dismissed): kept, and said once when the call is live. */
export function cardOutcome(
  call: LiveCall,
  cardId: string,
  state: VoiceCard["state"],
  result: string | null,
  href: string | null,
) {
  const card = call.cards.get(cardId);
  if (card?.state !== "waiting") return card ?? null;
  card.state = state;
  card.result = result;
  card.href = href;
  emit(call, { type: "card", card });
  if (state === "done" && !call.ended)
    send(call, { type: "session.commentary.append", delegation_id: null, content: V.said.done });
  return card;
}

/** A critical alert takes the screen: voice stops and says why. */
export function interrupt(call: LiveCall, content: string): void {
  send(call, {
    type: "session.commentary.append",
    delegation_id: null,
    content,
  });
}

/** `voice-daily` in the graph's words for this person: the minutes they get, and Connect for more unless they have. */
export function dailyLimit(
  who: VoiceWho,
  limitS: number,
): { copy: string; fix: string | null; fixCopy: string | null } {
  const c = condition("voice-daily", who.net, {
    minutes: String(Math.round(limitS / 60)),
    hours: hoursToNextUtcDay(Date.now()),
  });
  const more = who.who !== "wallet";
  return { copy: c.copy, fix: more ? "connect" : null, fixCopy: more ? c.fixCopy : null };
}

export async function endCall(call: LiveCall, reason: string, close = true): Promise<void> {
  if (call.ended) return;
  call.ended = reason;
  if (call.timer) clearInterval(call.timer);
  if (close) send(call, { type: "session.close" });
  const seconds = Math.min(
    Math.floor((Date.now() - call.startedMs) / 1000),
    Math.max(call.allowS, 0) + TICK_MS / 1000,
  );
  await db()
    .update(schema.voiceCalls)
    .set({ endedAt: sql`now()`, seconds, endReason: reason })
    .where(eq(schema.voiceCalls.id, call.id))
    .catch((error) => console.error("voice end", error));
  emit(call, { type: "minutes", usedS: call.usedBeforeS + seconds, limitS: call.limitS });
  emit(call, { type: "ended", reason, ...(reason === "limit" ? dailyLimit(call.who, call.limitS) : {}) });
  setTimeout(() => {
    try {
      call.sideband?.close({ code: 1000, reason: "ended" });
    } catch {}
  }, 3_000).unref?.();
  // Kept a minute so a reconnecting stream still learns how it ended.
  setTimeout(() => calls().delete(call.id), 60_000).unref?.();
}
