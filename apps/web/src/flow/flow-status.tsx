"use client";

import { CircleAlert, Clock, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { FLOW, failureCopy } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import type { FlowPhase } from "./run";
import { useElapsed } from "./use-money-action";

/**
 * The flow's state under a page's main button, the same on every page (flows/00-shared-money-flow.md): the wallet
 * step, "Sent · waiting for Hedera" with its seconds, "checking" (never "failed") while Hedera hasn't answered, the
 * plain reason and whether anything was charged when it failed, a declined signature, and another action's lock.
 * `done` is the page's own to show.
 */
export function FlowStatus({
  phase,
  wallet,
  onRetry,
}: {
  phase: FlowPhase | null;
  /** The wallet that signs; null for the test account (it signs in this browser). */
  wallet: string | null;
  onRetry?: () => void;
}) {
  const elapsed = useElapsed(phase?.phase === "accepted" ? phase.since : null);
  if (!phase || phase.phase === "done") return null;

  let line: ReactNode;
  let tone: "neutral" | "critical" = "neutral";
  let icon: ReactNode = null;
  switch (phase.phase) {
    case "preparing":
    case "wallet":
      icon = <LoaderCircle className="animate-spin" />;
      line = wallet ? FLOW.wallet(wallet) : FLOW.signing;
      break;
    case "accepted":
      icon = <LoaderCircle className="animate-spin" />;
      line = FLOW.accepted(elapsed);
      break;
    case "unknown":
      icon = <Clock />;
      line = (
        <>
          {FLOW.unknown}
          <span className="block text-neutral2">{FLOW.unknownBody}</span>
        </>
      );
      break;
    case "checking-last":
      icon = <Clock />;
      line = FLOW.checkingLast(FLOW.what[phase.activity.action] ?? phase.activity.action);
      break;
    case "rejected":
      line = FLOW.rejected;
      break;
    case "failed":
      tone = "critical";
      icon = <CircleAlert />;
      line = (
        <>
          {phase.message ?? failureCopy(phase.code)}
          <span className="block text-neutral2">{phase.charged ? FLOW.feeCharged : FLOW.nothingCharged}</span>
        </>
      );
      break;
  }

  return (
    <div className="pt-3">
      <p
        role={tone === "critical" ? "alert" : "status"}
        className={cn(
          "flex items-start justify-center gap-2 text-center text-body-3 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0",
          tone === "critical" ? "text-critical" : "text-neutral1",
        )}
      >
        {icon}
        <span>{line}</span>
      </p>
      {phase.phase === "failed" && onRetry ? (
        <div className="flex justify-center pt-2">
          <Button size="small" emphasis="secondary" onClick={onRetry}>
            {FLOW.tryAgain}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
