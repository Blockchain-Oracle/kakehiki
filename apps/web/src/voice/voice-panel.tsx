"use client";

import { condition, type Network } from "@kakehiki/core";
import { ArrowUp, Check, Mic, MicOff, PhoneOff, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { HOME } from "@/copy/agents";
import { VOICE_COPY as V } from "@/copy/voice";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { IconButton } from "@/kit/icon-button";
import type { VoiceCard } from "@/server/voice/turn";
import { useShell } from "@/shell/shell-state";
import {
  liveCall,
  type PageContext,
  post,
  sendText,
  setMuted,
  startVoice,
  stopVoice,
  voiceHandlers,
} from "./call";
import { confirmByCall, dismissCard, hrefWithCard } from "./cards";
import { useVoice, type VoiceState, voice } from "./store";

/**
 * The voice panel (flows/voice.md): one orb with its state under it, the conversation (spoken and typed turns in one
 * list, cards inline), the suggestion chips for this page, and a box to type in. It never blocks the page: Confirm on a
 * card moves to the screen's own flow and the panel stays open beside it.
 */
export function VoicePanel({ ctx, chips }: { ctx: PageContext; chips: readonly string[] }) {
  const v = useVoice();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const live =
    v.phase === "connecting" || v.phase === "listening" || v.phase === "thinking" || v.phase === "speaking";

  // The newest turn stays in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls on each new turn or caption
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [v.turns.length, v.hearing, v.label, v.typing]);

  if (!v.open) return null;
  const minutesLeft = v.limitS === null ? null : Math.max(0, Math.ceil((v.limitS - v.usedS) / 60));

  return (
    <section className="voice-panel" aria-label={V.title}>
      <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="text-subheading-1">{V.title}</h2>
          {minutesLeft !== null ? (
            <span className="text-body-4 text-neutral2 tabular-nums">
              {V.states.minutesLeft(minutesLeft)}
            </span>
          ) : null}
        </div>
        <IconButton size="small" label={V.close} onClick={() => voice.set({ open: false })}>
          <X />
        </IconButton>
      </header>

      <div className="flex flex-col items-center gap-3 px-5 pt-2 pb-4">
        <Orb state={v} />
        <StateLine v={v} net={ctx.net} />
        <Controls v={v} ctx={ctx} live={live} focusType={() => inputRef.current?.focus()} />
      </div>

      <div
        ref={listRef}
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto border-surface3 border-t px-5 py-4"
      >
        {v.turns.length === 0 && !v.hearing ? (
          <Idle chips={chips} onChip={(text) => void sendText(text, ctx)} />
        ) : (
          v.turns.map((t) =>
            t.card ? (
              <CardView key={t.id} card={t.card} />
            ) : (
              <Bubble key={t.id} from={t.role} text={t.text} />
            ),
          )
        )}
        {v.hearing ? <Bubble from="user" text={v.hearing} pending /> : null}
        {v.typing ? <p className="text-body-3 text-neutral2">{V.states.thinking}</p> : null}
        {v.stillThere && live ? (
          <div>
            <Button
              size="xsmall"
              emphasis="secondary"
              onClick={() => {
                voice.set({ stillThere: false });
                const call = liveCall();
                if (call) void post(call, { action: "nudge" });
              }}
            >
              {V.states.imHere}
            </Button>
          </div>
        ) : null}
        <FixButton v={v} focusType={() => inputRef.current?.focus()} />
      </div>

      <Composer ctx={ctx} inputRef={inputRef} disabled={v.typing} />
    </section>
  );
}

function Orb({ state }: { state: VoiceState }) {
  return (
    <div className="flex size-28 items-center justify-center" aria-hidden>
      <div
        className="voice-orb size-20"
        data-state={state.phase}
        data-muted={state.muted && state.phase === "listening" ? "true" : "false"}
        style={{ "--level": state.phase === "listening" ? state.level : 0 } as React.CSSProperties}
      />
    </div>
  );
}

function StateLine({ v, net }: { v: VoiceState; net: Network }) {
  let text: string;
  let tone = "text-neutral2";
  switch (v.phase) {
    case "connecting":
      text = V.states.connecting;
      break;
    case "listening":
      text = v.muted ? V.states.muted : V.states.listening;
      break;
    case "thinking":
      text = v.label ?? V.states.thinking;
      break;
    case "speaking":
      text = v.caption || V.states.speaking;
      tone = "text-neutral1";
      break;
    case "ended":
      text = `${V.states.ended}${v.endReason && V.states.endedWhy[v.endReason] ? ` · ${V.states.endedWhy[v.endReason]}` : ""}`;
      break;
    case "limit":
      text =
        v.error ?? condition("voice-daily", net, { minutes: String(Math.round((v.limitS ?? 0) / 60)) }).copy;
      tone = "text-warning";
      break;
    case "mic-blocked":
      text = condition("voice-mic-blocked", "testnet").copy;
      tone = "text-warning";
      break;
    case "unsupported":
      text = condition("voice-unsupported", "testnet").copy;
      tone = "text-warning";
      break;
    case "error":
      text = condition("voice-down", "testnet").copy;
      tone = "text-warning";
      break;
    default:
      text = V.idle;
  }
  return (
    <p
      className={cn("min-h-10 max-w-full text-center text-body-2 line-clamp-3", tone)}
      aria-live="polite"
      data-testid="voice-state"
    >
      {text}
    </p>
  );
}

function Controls({
  v,
  ctx,
  live,
  focusType,
}: {
  v: VoiceState;
  ctx: PageContext;
  live: boolean;
  focusType: () => void;
}) {
  if (v.phase === "unsupported" || v.phase === "error")
    return (
      <Button size="small" emphasis="secondary" onClick={focusType}>
        {condition("voice-down", "testnet").fixCopy}
      </Button>
    );
  if (!live)
    return (
      <Button size="medium" onClick={() => void startVoice(ctx)} disabled={v.phase === "limit"}>
        <Mic />
        {v.phase === "ended" ? V.startAgain : V.start}
      </Button>
    );
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-label={v.muted ? V.unmute : V.mute}
        aria-pressed={v.muted}
        disabled={v.phase === "connecting"}
        onClick={() => setMuted(!v.muted)}
        className={cn(
          "flex size-12 items-center justify-center rounded-full transition-colors duration-100 [&_svg]:size-5",
          v.muted ? "bg-neutral1 text-surface1" : "bg-surface2 text-neutral1 hover:bg-surface3",
        )}
      >
        {v.muted ? <MicOff /> : <Mic />}
      </button>
      <button
        type="button"
        aria-label={V.hangUp}
        onClick={() => void stopVoice("hangup")}
        className="flex size-12 items-center justify-center rounded-full bg-critical text-white transition-opacity duration-100 hover:opacity-90 [&_svg]:size-5"
      >
        <PhoneOff />
      </button>
    </div>
  );
}

function Idle({ chips, onChip }: { chips: readonly string[]; onChip: (text: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {chips.map((chip) => (
        <button
          key={chip}
          type="button"
          onClick={() => onChip(chip)}
          className="w-full rounded-16 border border-surface3 px-4 py-3 text-left text-body-3 text-neutral1 transition-colors duration-100 hover:bg-surface1-hovered"
        >
          {chip}
        </button>
      ))}
    </div>
  );
}

function Bubble({ from, text, pending }: { from: "user" | "assistant"; text: string; pending?: boolean }) {
  if (from === "user")
    return (
      <p
        className={cn(
          "max-w-[85%] self-end rounded-16 rounded-br-4 bg-surface2 px-3 py-2 text-body-3",
          pending ? "text-neutral2 italic" : "text-neutral1",
        )}
      >
        {text}
      </p>
    );
  return <p className="max-w-[92%] self-start text-body-3 text-neutral1">{text}</p>;
}

function CardView({ card }: { card: VoiceCard }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const waiting = card.state === "waiting";
  const refused = (error: string) => (HOME.refused as Record<string, string>)[error] ?? V.cards.failed;
  const confirm = async () => {
    if (card.handoff.type === "go") {
      const href = hrefWithCard(card);
      if (href) router.push(href);
      return;
    }
    if (card.handoff.type === "network") {
      voiceHandlers.network(card.handoff.net);
      return;
    }
    setBusy(true);
    await confirmByCall(card, refused);
    setBusy(false);
  };
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-16 border p-4",
        waiting ? "border-accent1/40 bg-accent2" : "border-surface3",
      )}
      data-testid="voice-card"
    >
      <div className="flex flex-col gap-1">
        <p className="text-body-2 text-neutral1">{card.title}</p>
        {waiting && card.line ? <p className="text-body-4 text-neutral2">{card.line}</p> : null}
      </div>
      {waiting ? (
        <div className="flex gap-2">
          <Button size="small" loading={busy} onClick={() => void confirm()}>
            {V.cards.confirm}
          </Button>
          {card.handoff.type === "go" ? (
            <Button
              size="small"
              emphasis="secondary"
              onClick={() => {
                const href = hrefWithCard(card);
                if (href) router.push(href);
              }}
            >
              {V.cards.change}
            </Button>
          ) : (
            <Button size="small" emphasis="secondary" onClick={() => changeOnPage(card, router)}>
              {V.cards.change}
            </Button>
          )}
          <Button size="small" emphasis="text" onClick={() => dismissCard(card)}>
            {V.cards.dismiss}
          </Button>
        </div>
      ) : (
        <p
          className={cn(
            "flex items-center gap-1.5 text-body-3",
            card.state === "done" ? "text-success" : "text-neutral2",
          )}
        >
          {card.state === "done" ? <Check className="size-4" /> : null}
          {card.result ?? (card.state === "done" ? V.cards.done : V.cards.cancelled)}
          {card.href ? (
            <a href={card.href} target="_blank" rel="noreferrer" className="ml-1 text-neutral1 underline">
              {V.cards.open}
            </a>
          ) : null}
        </p>
      )}
    </div>
  );
}

/** Change on a card confirmed by a click opens where that setting lives: the agent's settings, or Network. */
function changeOnPage(card: VoiceCard, router: ReturnType<typeof useRouter>) {
  if (card.handoff.type === "post") {
    const match = card.handoff.url.match(/\/api\/agents\/([0-9a-f-]{36})/);
    if (match) router.push(`/agents/${match[1]}?tab=settings`);
  } else if (card.handoff.type === "network") voiceHandlers.network(card.handoff.net);
}

function FixButton({ v, focusType }: { v: VoiceState; focusType: () => void }) {
  const router = useRouter();
  const { openPanel } = useShell();
  if (!v.fix?.fixCopy) return null;
  const { fix, fixCopy } = v.fix;
  const run = () => {
    if (fix === "connect") openPanel();
    else if (fix === "step:focus-chat") focusType();
    else if (fix.startsWith("place:")) router.push(fix.slice("place:".length));
    voice.set({ fix: null });
  };
  return (
    <div>
      <Button size="xsmall" emphasis="secondary" onClick={run}>
        {fixCopy}
      </Button>
    </div>
  );
}

function Composer({
  ctx,
  inputRef,
  disabled,
}: {
  ctx: PageContext;
  inputRef: React.RefObject<HTMLInputElement | null>;
  disabled: boolean;
}) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || disabled) return;
    setText("");
    void sendText(value, ctx);
  };
  return (
    <form onSubmit={submit} className="flex items-center gap-2 border-surface3 border-t px-4 py-3">
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={400}
        placeholder={V.typeHere}
        aria-label={V.typeHere}
        className="h-10 min-w-0 flex-1 rounded-12 bg-surface2 px-3 text-body-3 text-neutral1 outline-none placeholder:text-neutral3 focus-visible:ring-2 focus-visible:ring-neutral3"
      />
      <IconButton size="small" type="submit" label={V.send} disabled={!text.trim() || disabled}>
        <ArrowUp />
      </IconButton>
    </form>
  );
}
