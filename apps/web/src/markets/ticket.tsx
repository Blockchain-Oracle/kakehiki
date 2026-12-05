"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { type Condition, MARKET } from "@kakehiki/core";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { MARKETS, TICKET } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Segmented } from "@/kit/segmented";
import { motionBehavior } from "@/kit/use-media-query";
import { useOnline } from "@/live/online";
import { useShell } from "@/shell/shell-state";
import { formatCents, formatPays, formatUsdc } from "./format";
import { finalAt } from "./model";
import { presetValue, type Side } from "./ticket-model";
import { useFix } from "./use-fix";
import type { TicketState } from "./use-ticket";

const SIDE_STYLE = {
  up: { on: "bg-up text-on-fill", off: "bg-up-secondary text-up hover:bg-up/20" },
  down: { on: "bg-down text-on-fill", off: "bg-down-secondary text-down hover:bg-down/20" },
} as const;

const dollars = (n: number) => formatUsdc(BigInt(Math.round(n * 1e6)));
/** After a new test account is funded, how long the ticket waits for its button to reach Review before letting go. */
const RESUME_MS = 10_000;

/**
 * The ticket: which round, Up or Down, how much, what it gets, and one button that is either Review or the reason it
 * can't be yet with its fix (flows/trade.md). Everything checks as you type; nothing is refused for the first time in
 * the wallet.
 */
export function Ticket({ ticket, className }: { ticket: TicketState; className?: string }) {
  const clock = useClock();
  const { series, lane, side, quote, laneQuote, button } = ticket;
  const { openPanel } = useShell();
  const online = useOnline();
  const fix = useFix({
    net: ticket.net,
    account: ticket.account,
    snapshot: ticket.snapshot,
    setAmount: ticket.setAmountText,
    setLane: ticket.setLane,
  });
  const nextTime = clock.clock(series.next.startMs);
  const closesAt =
    lane === "live"
      ? series.live.endMs - MARKET.liveLaneCloseBeforeEndS * 1000
      : series.next.startMs - MARKET.nextLaneCloseBeforeStartS * 1000;
  const sideName = side === "up" ? MARKETS.up : side === "down" ? MARKETS.down : null;

  // Get started that ends in a new test account comes back here: the call goes on to its review once the account
  // reads ready (flows/money.md, "Done": the action that triggered it continues where it was).
  const section = useRef<HTMLElement>(null);
  const [resumed, setResumed] = useState(false);
  const { setReviewOpen } = ticket;
  useEffect(() => {
    if (!resumed) return;
    const timer = window.setTimeout(() => setResumed(false), RESUME_MS);
    return () => window.clearTimeout(timer);
  }, [resumed]);
  useEffect(() => {
    if (!resumed || button.kind !== "review") return;
    setResumed(false);
    setReviewOpen(true);
  }, [resumed, button.kind, setReviewOpen]);

  const onButton = () => {
    if (button.kind === "connect")
      openPanel("main", {
        label: TICKET.backToCall,
        run: () => {
          setResumed(true);
          section.current?.scrollIntoView({ block: "nearest", behavior: motionBehavior() });
        },
      });
    else if (button.kind === "fix") fix.run(button.condition);
    else if (button.kind === "review") ticket.setReviewOpen(true);
  };
  // Why the button can't go, once. A series-wide stop is said at the top, before side and amount, so not again here.
  const said: Condition | null =
    button.kind === "disabled" &&
    button.condition &&
    button.condition.id !== ticket.check?.id &&
    button.condition.id !== ticket.stop?.id
      ? button.condition
      : null;

  return (
    <section
      ref={section}
      data-ticket
      aria-label={MARKETS.upOrDown(series.asset)}
      className={cn("flex flex-col gap-3 rounded-24 border border-surface3 bg-surface1 p-4", className)}
    >
      <Segmented
        label={TICKET.lane}
        value={lane}
        onValueChange={ticket.setLane}
        options={[
          { value: "live", label: TICKET.live },
          { value: "next", label: TICKET.next(nextTime) },
        ]}
      />

      {ticket.stop ? (
        <div className="rounded-16 bg-surface2 px-3 py-2.5">
          <ConditionLine condition={ticket.stop} onFix={fix.run} />
        </div>
      ) : lane === "live" && series.lane.lane === "next" && series.lane.live === "not-open" ? (
        <OpenLive ticket={ticket} />
      ) : null}

      <SidePick ticket={ticket} muted={ticket.stop !== null} />
      <AmountField ticket={ticket} onFix={fix.run} />

      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 px-1 text-body-3 tabular-nums">
        <dt className="text-neutral2">{TICKET.youPay}</dt>
        <dd className="text-right text-neutral1">{dollars(ticket.amount)}</dd>
        <dt className="text-neutral2">{sideName ? TICKET.youGet(sideName) : TICKET.youGetRight}</dt>
        <dd className="text-right text-neutral1">
          {quote && ticket.amount > 0
            ? `${lane === "live" ? "≈ " : ""}${dollars(ticket.amount / quote.price)}`
            : "—"}
        </dd>
        <dt className="text-neutral2">{TICKET.maxLoss}</dt>
        <dd className="text-right text-neutral1">{dollars(ticket.amount)}</dd>
      </dl>

      {laneQuote ? (
        <p className="px-1 text-body-4 text-neutral2 tabular-nums">
          {TICKET.quiet(
            `${(laneQuote.spread * 100).toFixed(1).replace(/\.0$/, "")}¢`,
            clock.clock(closesAt, true),
          )}
          {lane === "next" && series.asset === "HBAR" ? ` · ${TICKET.upOnTie}` : ""}
        </p>
      ) : null}

      <Button
        variant={button.kind === "disabled" || button.kind === "busy" ? "default" : "branded"}
        size="large"
        fill
        disabled={button.kind === "disabled" || !online}
        loading={button.kind === "busy" || (button.kind === "fix" && fix.busy)}
        onClick={onButton}
        className="whitespace-normal text-center"
      >
        {button.label}
      </Button>
      {said ? <ConditionLine condition={said} onFix={fix.run} /> : null}

      <p className="flex flex-wrap items-center justify-center gap-x-1 text-body-4 text-neutral2 tabular-nums">
        {ticket.room !== null && sideName ? (
          <span>{TICKET.houseCan(dollars(ticket.room), sideName)} ·</span>
        ) : ticket.rooms ? (
          <span>{TICKET.houseCanBoth(dollars(ticket.rooms.up), dollars(ticket.rooms.down))} ·</span>
        ) : null}
        <Link href="/house" prefetch={false} className="text-accent1-ink hover:underline">
          {TICKET.limits}
        </Link>
      </p>
    </section>
  );
}

/**
 * Up and Down as a two-way choice: the chosen side filled in its colour, each with its price, what it pays and its
 * chance. Muted while a stop holds the series (said above them).
 */
function SidePick({ ticket, muted }: { ticket: TicketState; muted: boolean }) {
  const { laneQuote, side } = ticket;
  return (
    <RadioGroup
      value={side ?? ""}
      onValueChange={(next) => ticket.setSide(next as Side)}
      aria-label={TICKET.side}
      className="grid grid-cols-2 gap-2"
    >
      {(["up", "down"] as const).map((s) => {
        const q = laneQuote?.[s] ?? null;
        const chosen = side === s;
        const fair = laneQuote ? (s === "up" ? laneQuote.fairUp : 1 - laneQuote.fairUp) : null;
        return (
          <Radio.Root
            key={s}
            value={s}
            className={cn(
              "flex min-h-16 select-none flex-col items-center justify-center rounded-16 font-medium tabular-nums outline-none",
              "transition-[transform,background-color,color] duration-100 ease-fast active:scale-[0.98]",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral1",
              muted ? "bg-surface2 text-neutral2" : chosen ? SIDE_STYLE[s].on : SIDE_STYLE[s].off,
            )}
          >
            <span className="inline-flex items-center gap-1.5 text-button-1">
              {s === "up" ? MARKETS.up : MARKETS.down}
              {q ? (
                <span>{formatCents(q.price)}</span>
              ) : (
                <span aria-hidden className="h-4 w-8 animate-pulse rounded-full bg-current opacity-20" />
              )}
            </span>
            <span className="text-body-4 opacity-80">
              {q
                ? `${MARKETS.pays(formatPays(q.pays))}${fair !== null ? ` · ${TICKET.chance(Math.round(fair * 100))}` : ""}`
                : " "}
            </span>
          </Radio.Root>
        );
      })}
    </RadioGroup>
  );
}

/** Two decimals at most, one point, digits only: what a dollar amount can be. */
function cleanAmount(text: string): string {
  const digits = text.replace(/[^0-9.]/g, "");
  const [whole = "", ...rest] = digits.split(".");
  if (rest.length === 0) return whole.replace(/^0+(?=\d)/, "");
  return `${whole.replace(/^0+(?=\d)/, "") || "0"}.${rest.join("").slice(0, 2)}`;
}

/** The amount: a big centred number that shrinks as it grows, additive presets and Max, and the limit it crosses. */
function AmountField({ ticket, onFix }: { ticket: TicketState; onFix: (c: Condition) => void }) {
  const id = useId();
  const text = ticket.amountText;
  // A point is about a third of a digit's width: counted as a whole `ch` it left a gap after "$".
  const chars = text.length - (text.includes(".") ? 0.65 : 0);
  const size = text.length <= 4 ? "text-[36px]" : text.length <= 6 ? "text-[30px]" : "text-[24px]";
  const add = (value: number) =>
    ticket.setAmountText((Math.round((ticket.amount + value) * 100) / 100).toFixed(2));
  return (
    <div className="flex flex-col gap-2 rounded-20 bg-surface2 p-4">
      <label htmlFor={id} className="text-body-3 text-neutral2">
        {TICKET.amount}
      </label>
      <div
        className={cn(
          "flex items-baseline justify-center font-medium text-neutral1 tabular-nums leading-none",
          size,
        )}
      >
        <span className={text ? "text-neutral1" : "text-neutral3"}>$</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={text}
          onChange={(event) => ticket.setAmountText(cleanAmount(event.target.value))}
          aria-invalid={ticket.check ? true : undefined}
          aria-describedby={ticket.check ? `${id}-check` : undefined}
          className="min-w-[1ch] bg-transparent text-center outline-none placeholder:text-neutral3"
          style={{ width: `${Math.max(chars, 1) + 0.1}ch` }}
        />
      </div>
      <div className="flex flex-wrap justify-center gap-1.5">
        {TICKET.presets.map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => add(presetValue(label))}
            className="rounded-12 border border-surface3 bg-surface1 px-2.5 py-1 text-button-4 text-neutral1 tabular-nums hover:bg-surface1-hovered"
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          disabled={ticket.max === null || ticket.max <= 0}
          onClick={() => ticket.max !== null && ticket.setAmountText(ticket.max.toFixed(2))}
          className="rounded-12 border border-surface3 bg-surface1 px-2.5 py-1 text-button-4 text-accent1-ink hover:bg-surface1-hovered disabled:text-neutral3"
        >
          {TICKET.max}
        </button>
      </div>
      {ticket.check ? (
        <div id={`${id}-check`}>
          <ConditionLine condition={ticket.check} onFix={onFix} critical />
        </div>
      ) : null}
    </div>
  );
}

/** A condition said in one line, with its fix as a link-button when there is one. */
export function ConditionLine({
  condition,
  onFix,
  critical = false,
}: {
  condition: Condition;
  onFix: (c: Condition) => void;
  critical?: boolean;
}) {
  return (
    <p
      role={critical ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center justify-center gap-x-2 text-center text-body-4",
        critical ? "text-critical" : "text-neutral2",
      )}
    >
      <span>{condition.copy}</span>
      {condition.fix && condition.fixCopy ? (
        <button
          type="button"
          onClick={() => onFix(condition)}
          className="font-medium text-accent1-ink hover:underline"
        >
          {condition.fixCopy}
        </button>
      ) : null}
    </p>
  );
}

/**
 * The live tab while the live lane is shut: when it opens (its opening price waiting to be final), or, on a round
 * nobody has called, **Open live entries**, which asks the keeper to record the opening price (D46).
 */
function OpenLive({ ticket }: { ticket: TicketState }) {
  const { series, net, nowMs } = ticket;
  const [state, setState] = useState<"idle" | "asking" | "asked" | "failed">("idle");
  const [askedAt, setAskedAt] = useState(0);
  const final = finalAt(series.live.strike);
  const recorded = series.live.strike?.source === "chain";
  const recordsItself = (series.live.round?.positionCount ?? 0) > 0;
  if (recorded || recordsItself || state === "asked") {
    // Recorded within a few seconds of asking (or 15 s after the boundary by the keeper), final 30 s after that.
    const opens = final ?? Math.max(askedAt, series.live.startMs) + 40_000;
    const s = Math.max(1, Math.ceil((Math.max(opens, nowMs + 1000) - nowMs) / 1000));
    return (
      <p role="status" className="rounded-16 bg-surface2 px-3 py-2.5 text-center text-body-3 text-neutral2">
        {state === "asked" && !recorded ? `${TICKET.opening} · ` : ""}
        {TICKET.liveIn(s)}
      </p>
    );
  }
  const ask = async () => {
    setState("asking");
    try {
      const response = await fetch("/api/market/demand", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ net, boundaryMs: series.live.startMs }),
      });
      setAskedAt(Date.now());
      setState(response.ok ? "asked" : "failed");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="flex flex-col gap-2 rounded-16 bg-surface2 p-3">
      <p className="text-body-3 text-neutral2">{TICKET.openLiveBody}</p>
      <Button emphasis="secondary" size="small" loading={state === "asking"} onClick={() => void ask()}>
        {TICKET.openLive}
      </Button>
      {state === "failed" ? <p className="text-body-4 text-critical">{TICKET.openFailed}</p> : null}
    </div>
  );
}
