"use client";

import { condition, hoursToNextUtcDay, type Network, VOICE } from "@kakehiki/core";
import { ArrowUp, Check, ChevronRight, Mic, MicOff, PhoneOff, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type FormEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { HOME } from "@/copy/agents";
import { BORROW_FMT } from "@/copy/borrow";
import { VOICE_COPY as V } from "@/copy/voice";
import { SYSTEM } from "@/copy/web";
import { formatUsdRounded } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { IconButton } from "@/kit/icon-button";
import { TokenLogo } from "@/kit/token-logo";
import { useMediaQuery } from "@/kit/use-media-query";
import { useOnline } from "@/live/online";
import type { VoiceCard, VoiceLink } from "@/server/voice/turn";
import { useMoney } from "@/settings/use-money";
import { useShell } from "@/shell/shell-state";
import {
  liveCall,
  type PageContext,
  post,
  retryText,
  sendText,
  setMuted,
  startVoice,
  stopVoice,
  voiceHandlers,
} from "./call";
import { confirmByCall, dismissCard, hrefWithCard } from "./cards";
import { useVoice, type VoiceState, type VoiceTurn, voice } from "./store";

/** The panel is a bottom sheet below 48rem, as globals.css draws it. */
const SHEET_QUERY = "(max-width: 47.98rem)";
/** A downward drag this long closes the sheet. */
const SWIPE_CLOSE_PX = 80;
/** Cards that move money: their Confirm is the money action's pink. */
const MONEY_CARDS = new Set<VoiceCard["kind"]>(["call", "repay", "top-up", "budget", "treasury-sign"]);

/**
 * The voice panel (flows/voice.md): one orb with its state, the conversation (spoken and typed turns in one list,
 * cards inline, a waiting card pinned above the box until it settles), the page's suggestion chips, and a box to type
 * in. It never blocks the page: Confirm on a card moves to the screen's own flow and the panel stays open beside it.
 * Once a conversation starts the orb folds into one row (always on a phone; between calls on a desktop), so the
 * conversation gets the room.
 */
export function VoicePanel({
  ctx,
  chips,
  title,
}: {
  ctx: PageContext;
  chips: readonly string[];
  title: string;
}) {
  const v = useVoice();
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sheet = useMediaQuery(SHEET_QUERY);
  const close = () => voice.set({ open: false });
  const swipe = useSwipeToClose(sheet, close);
  const live =
    v.phase === "connecting" || v.phase === "listening" || v.phase === "thinking" || v.phase === "speaking";
  const hasTurns = v.turns.length > 0 || !!v.hearing;
  const compact = hasTurns && (sheet || !live);
  // Offline, Start talking and send say so and wait, as the ticket's actions do.
  const online = useOnline();
  const focusType = () => inputRef.current?.focus();

  // The newest turn stays in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls on each new turn or caption
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [v.turns.length, v.hearing, v.label, v.typing]);

  // Escape closes it at every width, unless focus is in something else on the page (a modal, a field) that owns it.
  useEffect(() => {
    if (!v.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const focused = document.activeElement;
      if (focused && focused !== document.body && !panelRef.current?.contains(focused)) return;
      voice.set({ open: false });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [v.open]);

  if (!v.open) return null;

  // While it speaks, the answer being said is the newest assistant turn: marked there, not repeated as a caption.
  const last = v.turns.at(-1);
  const speakingId = v.phase === "speaking" && last?.role === "assistant" ? last.id : null;
  const waiting = v.turns.filter((t) => t.card?.state === "waiting");
  const pinned = waiting.at(-1) ?? null;

  return (
    <section ref={panelRef} className="voice-panel" aria-label={title} style={swipe.style}>
      <div {...swipe.handlers} className={cn(sheet && "touch-none")}>
        {sheet ? (
          <div className="flex justify-center pt-2" aria-hidden>
            <span className="h-1 w-8 rounded-full bg-neutral3" />
          </div>
        ) : null}
        <header className={cn("flex items-center justify-between gap-3 px-5 pb-2", sheet ? "pt-2" : "pt-4")}>
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="truncate text-subheading-1">{title}</h2>
            <MinutesLeft v={v} />
          </div>
          <IconButton size="small" label={V.close} onClick={close}>
            <X />
          </IconButton>
        </header>
      </div>

      {compact ? (
        <div className="flex items-center gap-3 px-4 pb-3">
          <Orb state={v} small />
          <StateLine v={v} net={ctx.net} compact speakingShown={!!speakingId} />
          <Controls v={v} ctx={ctx} live={live} online={online} focusType={focusType} compact />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 px-5 pt-2 pb-4">
          <Orb state={v} />
          <StateLine v={v} net={ctx.net} speakingShown={!!speakingId} />
          <Controls v={v} ctx={ctx} live={live} online={online} focusType={focusType} />
        </div>
      )}

      <div
        ref={listRef}
        className={cn(
          "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto border-surface3 border-t px-5 py-4",
          hasTurns && "[mask-image:linear-gradient(to_bottom,transparent,black_16px)]",
        )}
      >
        {!hasTurns ? (
          <Idle chips={chips} onChip={(text) => void sendText(text, ctx)} />
        ) : (
          v.turns.map((t) =>
            t.card ? (
              t.id === pinned?.id ? null : (
                <CardView key={t.id} card={t.card} />
              )
            ) : (
              <Bubble key={t.id} turn={t} speaking={t.id === speakingId} ctx={ctx} focusType={focusType} />
            ),
          )
        )}
        {v.hearing ? <UserBubble text={v.hearing} pending /> : null}
        {v.typing ? <p className="text-body-3 text-neutral2">{v.label ?? V.states.thinking}</p> : null}
        {v.stillThere && live ? <StillThere /> : null}
        {v.phase !== "limit" ? <FixButton v={v} focusType={focusType} /> : null}
      </div>

      {pinned?.card ? (
        <div className="border-surface3 border-t px-4 py-3">
          <CardView card={pinned.card} />
        </div>
      ) : null}
      {hasTurns ? (
        <ChipRow
          // What was already asked in this conversation isn't offered again.
          chips={chips.filter((chip) => !v.turns.some((t) => t.role === "user" && t.text === chip))}
          disabled={v.typing}
          onChip={(text) => void sendText(text, ctx)}
        />
      ) : null}
      <Composer ctx={ctx} inputRef={inputRef} disabled={v.typing} online={online} divided={!hasTurns} />
    </section>
  );
}

/** The sheet follows a downward drag on its handle and header, and closes past `SWIPE_CLOSE_PX`. */
function useSwipeToClose(enabled: boolean, onClose: () => void) {
  const start = useRef<number | null>(null);
  const [dy, setDy] = useState(0);
  if (!enabled) return { handlers: {}, style: undefined };
  return {
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        if (e.button === 0) start.current = e.clientY;
      },
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        if (start.current === null) return;
        const d = Math.max(0, e.clientY - start.current);
        if (d > 4 && !e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.setPointerCapture(e.pointerId);
        setDy(d);
      },
      onPointerUp: () => {
        if (start.current === null) return;
        start.current = null;
        if (dy > SWIPE_CLOSE_PX) onClose();
        setDy(0);
      },
      onPointerCancel: () => {
        start.current = null;
        setDy(0);
      },
    },
    style: dy > 0 ? { transform: `translateY(${dy}px)`, animation: "none", transition: "none" } : undefined,
  };
}

/** What's left of the day's talking: minutes, and minutes and seconds under five; nothing once it's used. */
function MinutesLeft({ v }: { v: VoiceState }) {
  if (v.limitS === null) return null;
  const leftS = Math.max(0, Math.floor(v.limitS - v.usedS));
  if (leftS <= 0) return null;
  const text =
    leftS < 300
      ? V.states.timeLeft(`${Math.floor(leftS / 60)}:${String(leftS % 60).padStart(2, "0")}`)
      : V.states.minutesLeft(Math.floor(leftS / 60));
  return <span className="shrink-0 text-body-4 text-neutral2 tabular-nums">{text}</span>;
}

function Orb({ state, small = false }: { state: VoiceState; small?: boolean }) {
  return (
    <div
      className={cn("flex shrink-0 items-center justify-center", small ? "size-10" : "size-28")}
      aria-hidden
    >
      <div
        className={cn("voice-orb", small ? "size-8" : "size-20")}
        data-state={state.phase}
        data-muted={state.muted && state.phase === "listening" ? "true" : "false"}
        style={{ "--level": state.phase === "listening" ? state.level : 0 } as React.CSSProperties}
      />
    </div>
  );
}

function StateLine({
  v,
  net,
  compact = false,
  speakingShown,
}: {
  v: VoiceState;
  net: Network;
  compact?: boolean;
  /** The answer being said is marked in the conversation, so the line just says "Speaking". */
  speakingShown: boolean;
}) {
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
      // Before any answer of ours (its greeting), GPT-Live's own words are the only place it's written.
      text = speakingShown ? V.states.speaking : v.caption || V.states.speaking;
      tone = "text-neutral1";
      break;
    case "ended":
      text = (v.endReason && V.states.endedWhy[v.endReason]) || V.states.ended;
      break;
    case "limit":
      text =
        v.error ??
        condition("voice-daily", net, {
          minutes: String(Math.round((v.limitS ?? 0) / 60)),
          hours: hoursToNextUtcDay(Date.now()),
        }).copy;
      tone = "text-warning-ink";
      break;
    case "mic-blocked":
      text = condition("voice-mic-blocked", "testnet").copy;
      tone = "text-warning-ink";
      break;
    case "unsupported":
      text = condition("voice-unsupported", "testnet").copy;
      tone = "text-warning-ink";
      break;
    case "error":
      text = condition("voice-down", "testnet").copy;
      tone = "text-warning-ink";
      break;
    default:
      // The invitation is for an empty panel; above a conversation the orb and Start talking say it.
      text = compact ? "" : V.idle;
  }
  return (
    <p
      className={cn(
        "max-w-full",
        compact
          ? "min-w-0 flex-1 text-left text-body-3 line-clamp-3"
          : "min-h-10 text-balance text-center text-body-2 line-clamp-3",
        tone,
      )}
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
  online,
  focusType,
  compact = false,
}: {
  v: VoiceState;
  ctx: PageContext;
  live: boolean;
  online: boolean;
  focusType: () => void;
  compact?: boolean;
}) {
  const runFix = useRunFix(focusType);
  if (v.phase === "unsupported" || v.phase === "error")
    return (
      <Button size="small" emphasis="secondary" onClick={focusType} className="shrink-0">
        {condition("voice-down", "testnet").fixCopy}
      </Button>
    );
  // At the day's limit its fix takes Start talking's place, right under the line that says why.
  if (v.phase === "limit" && v.fix?.fixCopy) {
    const fix = v.fix;
    return (
      <Button
        size={compact ? "small" : "medium"}
        variant={fix.fix === "connect" ? "branded" : "default"}
        onClick={() => runFix(fix.fix)}
        className="shrink-0"
      >
        {fix.fixCopy}
      </Button>
    );
  }
  if (!live)
    return (
      <Button
        size={compact ? "small" : "medium"}
        onClick={() => void startVoice(ctx)}
        disabled={v.phase === "limit" || !online}
        className="shrink-0"
      >
        <Mic />
        {online
          ? v.phase === "ended"
            ? V.startAgain
            : V.start
          : SYSTEM.offlineAction(v.phase === "ended" ? V.startAgain : V.start)}
      </Button>
    );
  const round = compact ? "size-10 [&_svg]:size-4" : "size-12 [&_svg]:size-5";
  return (
    <div className="flex shrink-0 items-center gap-3">
      <button
        type="button"
        aria-label={v.muted ? V.unmute : V.mute}
        aria-pressed={v.muted}
        disabled={v.phase === "connecting"}
        onClick={() => setMuted(!v.muted)}
        className={cn(
          "flex items-center justify-center rounded-full transition-colors duration-100",
          round,
          v.muted ? "bg-neutral1 text-surface1" : "bg-surface2 text-neutral1 hover:bg-surface3",
        )}
      >
        {v.muted ? <MicOff /> : <Mic />}
      </button>
      <button
        type="button"
        aria-label={V.hangUp}
        onClick={() => void stopVoice("hangup")}
        className={cn(
          "flex items-center justify-center rounded-full bg-critical text-white transition-opacity duration-100 hover:opacity-90",
          round,
        )}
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

/** The page's chips stay on offer once a conversation starts: one row over the box, sideways on a phone. */
function ChipRow({
  chips,
  disabled,
  onChip,
}: {
  chips: readonly string[];
  disabled: boolean;
  onChip: (text: string) => void;
}) {
  if (chips.length === 0) return null;
  return (
    // Sideways on a phone; at desktop widths it wraps, so no chip sits past an edge a mouse can't scroll.
    <div className="flex gap-2 overflow-x-auto border-surface3 border-t px-4 pt-3 [scrollbar-width:none] md:flex-wrap md:overflow-visible">
      {chips.map((chip) => (
        <button
          key={chip}
          type="button"
          disabled={disabled}
          onClick={() => onChip(chip)}
          className="shrink-0 whitespace-nowrap rounded-full border border-surface3 px-3 py-1.5 text-body-4 text-neutral1 transition-colors duration-100 hover:bg-surface1-hovered disabled:opacity-50"
        >
          {chip}
        </button>
      ))}
    </div>
  );
}

function UserBubble({ text, pending }: { text: string; pending?: boolean }) {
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
}

function Bubble({
  turn,
  speaking,
  ctx,
  focusType,
}: {
  turn: VoiceTurn;
  speaking: boolean;
  ctx: PageContext;
  focusType: () => void;
}) {
  const runFix = useRunFix(focusType);
  if (turn.role === "user") return <UserBubble text={turn.text} />;
  const fix = turn.fix?.fixCopy ? turn.fix : null;
  return (
    <div
      className={cn(
        "flex max-w-[92%] flex-col items-start gap-1.5 self-start",
        speaking && "-ml-3 border-accent1 border-l-2 pl-2.5",
      )}
    >
      <p className={cn("text-body-3", turn.retry ? "text-warning-ink" : "text-neutral1")}>{turn.text}</p>
      {turn.link ? <AnswerLink link={turn.link} /> : null}
      {turn.retry ? (
        <Button size="xsmall" emphasis="secondary" onClick={() => retryText(turn.id, ctx)}>
          {V.retry}
        </Button>
      ) : null}
      {fix ? (
        <Button
          size="xsmall"
          variant={fix.fix === "connect" ? "branded" : "default"}
          emphasis={fix.fix === "connect" ? "primary" : "secondary"}
          onClick={() => runFix(fix.fix)}
        >
          {fix.fixCopy}
        </Button>
      ) : null}
    </div>
  );
}

/** "How a round works" is written for BTC; on a series page it opens that page's own asset at the cadence asked. */
function onScreenSeries(href: string, pathname: string): string {
  const here = pathname.match(/^\/markets\/(btc|eth|hbar)\/(5m|15m)/);
  return here ? href.replace(/^\/markets\/btc\//, `/markets/${here[1]}/`) : href;
}

function AnswerLink({ link }: { link: VoiceLink }) {
  const pathname = usePathname();
  return (
    <Link
      href={onScreenSeries(link.href, pathname)}
      className="flex items-center gap-0.5 text-body-4 text-neutral2 transition-colors duration-100 hover:text-neutral1 [&_svg]:size-3.5"
    >
      {link.label}
      <ChevronRight aria-hidden />
    </Link>
  );
}

/** "Still there?" with the time left before the call ends on its own, beside I'm here. */
function StillThere() {
  const [left, setLeft] = useState<number>(VOICE.silenceEndS);
  useEffect(() => {
    const timer = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-body-3 text-neutral2 tabular-nums">{V.stillThereLine(left)}</p>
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
  );
}

function CardView({ card }: { card: VoiceCard }) {
  const router = useRouter();
  const money = useMoney();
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
        {card.figure ? (
          <>
            <p className="flex items-center gap-2 text-heading-3 text-neutral1 tabular-nums">
              <TokenLogo symbol={card.figure.token} className="size-6" />
              {money(
                card.figure.token === "USDC"
                  ? formatUsdRounded(card.figure.amount)
                  : BORROW_FMT.hbar(card.figure.amount),
              )}
            </p>
            <p className="text-body-3 text-neutral1">{card.figure.action}</p>
          </>
        ) : (
          <p className="text-body-2 text-neutral1">{card.title}</p>
        )}
        {waiting && card.line ? <p className="text-body-4 text-neutral2">{card.line}</p> : null}
      </div>
      {waiting ? (
        <div className="flex gap-2">
          <Button
            size="small"
            variant={MONEY_CARDS.has(card.kind) ? "branded" : "default"}
            loading={busy}
            onClick={() => void confirm()}
          >
            {V.cards.confirm}
          </Button>
          <Button
            size="small"
            emphasis="secondary"
            onClick={() => {
              const href = hrefWithCard(card, "change");
              if (href) router.push(href);
              else changeOnPage(card, router);
            }}
          >
            {V.cards.change}
          </Button>
          <Button size="small" emphasis="text" onClick={() => dismissCard(card)}>
            {V.cards.dismiss}
          </Button>
        </div>
      ) : (
        <p
          className={cn(
            "flex flex-wrap items-center gap-1.5 text-body-3",
            card.state === "done" ? "text-success" : "text-neutral2",
          )}
        >
          {card.state === "done" ? <Check className="size-4" /> : null}
          {card.result ?? (card.state === "done" ? V.cards.done : V.cards.cancelled)}
          {card.href ? (
            card.href.includes("hashscan.io") ? (
              <HashscanLink href={card.href} className="ml-1 text-body-3">
                {V.cards.transaction}
              </HashscanLink>
            ) : (
              <Link href={card.href} className="ml-1 text-accent1-ink hover:underline">
                {V.cards.open}
              </Link>
            )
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

/** Runs a refusal's fix as the graph writes it: connect, focus the box, or open a place. */
function useRunFix(focusType: () => void) {
  const router = useRouter();
  const { openPanel } = useShell();
  return (fix: string) => {
    if (fix === "connect") openPanel();
    else if (fix === "step:focus-chat") focusType();
    else if (fix.startsWith("place:")) router.push(fix.slice("place:".length));
    // The day's limit keeps its fix until a connected wallet or a new day lifts it (the day is read again).
    if (voice.get().phase !== "limit") voice.set({ fix: null });
  };
}

function FixButton({ v, focusType }: { v: VoiceState; focusType: () => void }) {
  const runFix = useRunFix(focusType);
  if (!v.fix?.fixCopy) return null;
  const { fix, fixCopy } = v.fix;
  return (
    <div>
      <Button
        size="small"
        variant={fix === "connect" ? "branded" : "default"}
        emphasis={fix === "connect" ? "primary" : "secondary"}
        onClick={() => runFix(fix)}
      >
        {fixCopy}
      </Button>
    </div>
  );
}

function Composer({
  ctx,
  inputRef,
  disabled,
  online,
  divided,
}: {
  ctx: PageContext;
  inputRef: React.RefObject<HTMLInputElement | null>;
  disabled: boolean;
  online: boolean;
  /** A rule above it when nothing (the chips row) sits between it and the list. */
  divided: boolean;
}) {
  const [text, setText] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || disabled || !online) return;
    setText("");
    void sendText(value, ctx);
  };
  return (
    <form
      onSubmit={submit}
      className={cn("flex items-center gap-2 px-4 py-3", divided && "border-surface3 border-t")}
    >
      <input
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={400}
        placeholder={online ? V.typeHere : SYSTEM.offlineAction(V.typeHere)}
        aria-label={V.typeHere}
        className="h-10 min-w-0 flex-1 rounded-12 bg-surface2 px-3 text-body-3 text-neutral1 outline-none placeholder:text-neutral2 focus-visible:ring-2 focus-visible:ring-neutral3"
      />
      <IconButton
        size="small"
        type="submit"
        label={online ? V.send : SYSTEM.offlineAction(V.send)}
        disabled={!text.trim() || disabled || !online}
      >
        <ArrowUp />
      </IconButton>
    </form>
  );
}
