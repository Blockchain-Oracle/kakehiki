"use client";

import { MARKET } from "@kakehiki/core";
import { Check, CircleAlert, ExternalLink, X } from "lucide-react";
import type { ReactNode } from "react";
import { FLOW, failureCopy, REVIEW } from "@/copy/web";
import type { FlowPhase } from "@/flow/run";
import { useElapsed } from "@/flow/use-money-action";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { feeHbar } from "./call-tx";

/** A review holds its price this long; then a moved price asks before it's used (flows/trade.md). */
export const HOLD_S = 20;
/** A request still waiting this long offers "Fill it myself" (D37). */
export const WAITING_LONG_MS = 8_000;

export interface StepView {
  id: string;
  label: string;
  icon: ReactNode;
  oneTime?: boolean;
  /** The house's step (a fill): it isn't signed, so its icon sits on a stronger disc. */
  house?: boolean;
}

/**
 * The progress list of a money action, as the review and the sell-back show it: a heading and "Step 1 of 3", then 40 px
 * rows, each with its icon, a dotted line to the next, the active one pulsing; a finished step turns to a check, a
 * failed one to a cross with its reason beside it. `at` is -1 for the list shown ahead of time, before anything is signed.
 */
export function StepList({
  steps,
  at,
  head,
  failed,
  note,
}: {
  steps: StepView[];
  at: number;
  head: string;
  failed: boolean;
  note: ReactNode;
}) {
  return (
    <section aria-label={head} className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3 pb-1 text-body-3">
        <span className="text-neutral1">{head}</span>
        {at >= 0 && steps.length > 1 ? (
          <span className="shrink-0 text-neutral2 tabular-nums">{REVIEW.stepOf(at + 1, steps.length)}</span>
        ) : null}
      </div>
      <ol className="flex flex-col">
        {steps.map((step, i) => {
          const done = at > i;
          const now = at === i;
          const bad = now && failed;
          return (
            <li key={step.id} className="relative flex gap-3" aria-current={now ? "step" : undefined}>
              {i < steps.length - 1 ? (
                <span
                  aria-hidden
                  className="absolute top-8 -bottom-2 left-[11px] border-l-2 border-dotted border-surface3"
                />
              ) : null}
              <span className="relative mt-2 flex size-6 shrink-0 items-center justify-center">
                {now && !bad ? (
                  <span aria-hidden className="absolute inset-0 animate-pulse-ring rounded-full bg-accent1" />
                ) : null}
                <span
                  aria-hidden
                  className={cn(
                    "relative flex size-6 items-center justify-center overflow-hidden rounded-full [&_svg]:size-3.5",
                    done
                      ? "bg-success text-white"
                      : bad
                        ? "bg-critical text-white"
                        : step.house
                          ? "bg-surface3 text-neutral1"
                          : "bg-surface2",
                    !done && !now && "opacity-50",
                  )}
                >
                  {done ? <Check strokeWidth={3} /> : bad ? <X strokeWidth={3} /> : step.icon}
                </span>
              </span>
              <div className="flex min-h-10 min-w-0 flex-1 flex-col justify-center py-2">
                <span
                  className={cn(
                    "flex items-baseline justify-between gap-2 text-body-2",
                    done || now ? "text-neutral1" : "text-neutral2",
                  )}
                >
                  <span>
                    {step.label}
                    <span className="sr-only">{done ? " ✓" : bad ? " ✗" : ""}</span>
                  </span>
                  {step.oneTime && !done ? (
                    <span className="shrink-0 text-body-4 text-neutral3">{REVIEW.oneTime}</span>
                  ) : null}
                </span>
                {now ? note : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Under the active signed step. The step's own label already names the wallet ("Confirm your call in MetaMask"), so
 * this says what the page is doing meanwhile: waiting for the signature, then "Sent · waiting for Hedera · 3 s", or why
 * it stopped.
 */
export function PhaseNote({ phase, wallet }: { phase: FlowPhase | null; wallet: string | null }) {
  const elapsed = useElapsed(phase?.phase === "accepted" ? phase.since : null);
  if (!phase || phase.phase === "done") return null;
  let line: ReactNode;
  let critical = false;
  switch (phase.phase) {
    case "preparing":
    case "wallet":
      line = wallet ? FLOW.awaitingSignature : FLOW.signing;
      break;
    case "accepted":
      line = FLOW.accepted(elapsed);
      break;
    case "unknown":
      line = `${FLOW.unknown} · ${FLOW.unknownBody}`;
      break;
    case "checking-last":
      line = FLOW.checkingLast(FLOW.what[phase.activity.action] ?? phase.activity.action);
      break;
    case "rejected":
      line = FLOW.rejected;
      break;
    case "failed":
      critical = true;
      line = `${phase.message ?? failureCopy(phase.code)} · ${phase.charged ? FLOW.feeCharged : FLOW.nothingCharged}`;
      break;
  }
  return (
    <span
      role={critical ? "alert" : "status"}
      className={cn("text-body-3 tabular-nums", critical ? "text-critical" : "text-neutral2")}
    >
      {line}
    </span>
  );
}

/**
 * Under a fill step: how long until the request lapses on its own (and what that means), and after 8 s, "Still waiting
 * for the house" with "Fill it myself" and its fee, from the first proof in the request's window that this page kept
 * (D37). An entry lapses with its stake back; a sell-back lapses with the position still yours.
 */
export function FillNote({
  createdS,
  sinceMs,
  nowMs,
  lapse,
  fee,
  error,
  busy,
  phase,
  wallet,
  onFill,
}: {
  createdS: number;
  sinceMs: number;
  nowMs: number;
  lapse: (seconds: number) => string;
  fee: string | null;
  error: string | null;
  busy: boolean;
  phase: FlowPhase | null;
  wallet: string | null;
  onFill: () => void;
}) {
  const waited = nowMs - sinceMs;
  const left = Math.max(0, createdS + MARKET.requestTtlS - Math.floor(nowMs / 1000));
  const long = waited >= WAITING_LONG_MS;
  return (
    <span className="flex flex-col gap-2" role="status">
      <span className="text-body-3 text-neutral2 tabular-nums">
        {long ? `${REVIEW.steps.fillWaiting} · ` : ""}
        {lapse(left)}
      </span>
      {long ? (
        <span className="flex flex-col items-start gap-1.5">
          <Button size="small" emphasis="secondary" loading={busy} disabled={busy} onClick={onFill}>
            {REVIEW.fillMyself}
            {fee ? <span className="text-neutral2"> · {REVIEW.fillFee(fee)}</span> : null}
          </Button>
          {busy ? <PhaseNote phase={phase} wallet={wallet} /> : null}
          {error ? (
            <span role="alert" className="text-body-3 text-critical">
              {error}
            </span>
          ) : (
            <span className="text-body-4 text-neutral3">{REVIEW.fillMyselfWhy}</span>
          )}
        </span>
      ) : null}
    </span>
  );
}

/** A note in a flow: what happened or what stops it, and its fix (`action`) on a row of its own under the words. */
export function Notice({
  tone,
  children,
  action,
}: {
  tone: "neutral" | "critical";
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role={tone === "critical" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-16 p-3 text-body-3 [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
        tone === "critical" ? "bg-critical-secondary text-critical" : "bg-surface2 text-neutral1",
      )}
    >
      <CircleAlert aria-hidden />
      <div className="min-w-0 flex-1">
        {children}
        {action ? <div className="mt-2 flex flex-wrap items-center gap-3">{action}</div> : null}
      </div>
    </div>
  );
}

export function HashScanLink({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-body-3 text-accent1-ink hover:underline"
    >
      {FLOW.onHashScan}
      <ExternalLink aria-hidden className="size-3.5" />
    </a>
  );
}

/** Two-column row of a review: the label left, the value right. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-neutral2">{label}</dt>
      <dd className="min-w-0 text-right text-neutral1">{children}</dd>
    </div>
  );
}

/** The held price's countdown: a ring that empties over twenty seconds. */
export function HoldRing({ left }: { left: number }) {
  const r = 6;
  const c = 2 * Math.PI * r;
  return (
    <span className="inline-flex items-center" title={REVIEW.held(left)}>
      <svg viewBox="0 0 16 16" className="size-4 -rotate-90" aria-hidden>
        <circle cx="8" cy="8" r={r} fill="none" strokeWidth="2" className="stroke-surface3" />
        <circle
          cx="8"
          cy="8"
          r={r}
          fill="none"
          strokeWidth="2"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - left / HOLD_S)}
          strokeLinecap="round"
          className="stroke-accent1 transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <span className="sr-only">{REVIEW.held(left)}</span>
    </span>
  );
}

/**
 * The network fee line of a review: "≈ $0.029 · 0.65 HBAR" for the gas a call needs at Hedera's gas price (charged on
 * at least 80% of the limit, D52), "…" while the price is read, and a fallback when it can't be.
 */
export function feeLine(
  gas: bigint,
  tinybarsPerGas: number | null,
  hbarUsd: number | null,
  failed: boolean,
): string {
  if (tinybarsPerGas === null) return failed ? REVIEW.feeUnknown : "…";
  const hbar = feeHbar(gas, tinybarsPerGas);
  const usd = hbarUsd !== null ? `$${(hbar * hbarUsd).toFixed(hbar * hbarUsd < 0.1 ? 3 : 2)}` : "—";
  return REVIEW.feeLine(hbar.toFixed(2), usd);
}
