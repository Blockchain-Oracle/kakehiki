"use client";

import type { Network } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { Bot, Check, ChevronRight, CircleAlert, Clock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { pictureUrl } from "@/agents/api";
import { useClock } from "@/clock/use-clock";
import { TREASURY_COPY as T } from "@/copy/treasury";
import { failureCopy } from "@/copy/web";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { AccountAvatar } from "@/kit/account-avatar";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { voiceActionDone } from "@/voice/cards";
import { useOwner } from "@/wallet/owner-session";
import { hashscanAt, hashscanTx } from "@/wallet/sign";
import { askCancel, type ProposalView, type TreasuryView } from "./api";
import { holderName, moveLine, STATE_TONE, stillNeeded, who } from "./model";
import { prepareApprove, prepareCancel } from "./sign";
import { useTreasurySigner } from "./use-signer";

const P = T.proposal;

/**
 * What the connected account can do with one proposal, and doing it: Approve (`ScheduleSign`, or HIP-755 from an EVM
 * wallet), Cancel (its own `ScheduleDelete` when it proposed it or holds the cancel key, else an ask to the app when
 * the app holds it), each through the shared money flow; every refusal said with its condition's words.
 */
export function useProposalActions(view: TreasuryView, p: ProposalView) {
  const network = view.net;
  const queryClient = useQueryClient();
  const { active, signer, wallet } = useTreasurySigner(network);
  const owner = useOwner(active, network);
  const sign = useMoneyAction();
  const remove = useMoneyAction();
  const [note, setNote] = useState<string | null>(null);
  const you = active?.accountId ?? null;
  const seat = view.owners.find((o) => o.accountId === you) ?? null;
  const signed = p.signers.some((s) => s.accountId === you);
  const incoming = p.move.kind === "owners" && (p.move.accounts ?? []).some((o) => o.accountId === you);
  const canSign = !!seat || incoming;
  // An EVM wallet signs by HIP-755: its key must be the owner's ECDSA key.
  const evmCanSign = !signer?.native && (seat?.keyType ?? "ECDSA_SECP256K1") === "ECDSA_SECP256K1";
  const cancelSelf = !!signer?.native && (p.proposedBy === you || view.cancelBy === you);
  const cancelByApp = view.cancelBy === "app" && !!seat;
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["treasury", network, view.accountId] });
    void queryClient.invalidateQueries({ queryKey: ["treasuries", network] });
  };

  const approve = async () => {
    if (!active || !signer) return;
    setNote(null);
    const end = await sign.run(
      {
        action: "treasury-sign",
        network,
        account: active,
        to: p.scheduleId,
        prepare: () => prepareApprove(signer, p.scheduleId),
      },
      { done: P.signDone, failed: P.signFailed },
    );
    if (end.phase === "failed" && end.code === "SCHEDULE_ALREADY_EXECUTED") setNote(P.alreadyExecuted);
    if (end.phase === "done")
      voiceActionDone("treasury-sign", { result: P.signDone, href: hashscanTx(network, end.txId) });
    else if (end.phase === "failed")
      voiceActionDone("treasury-sign", { state: "failed", result: P.signFailed });
    refresh();
    // The mirror shows the signature a few seconds after consensus.
    setTimeout(refresh, 4_000);
  };

  const cancel = async () => {
    if (!active) return;
    setNote(null);
    if (cancelSelf && signer) {
      await remove.run(
        {
          action: "treasury-cancel",
          network,
          account: active,
          to: p.scheduleId,
          prepare: () => prepareCancel(signer, p.scheduleId),
        },
        { done: P.cancelDone, failed: P.cancelFailed },
      );
      refresh();
      setTimeout(refresh, 4_000);
      return;
    }
    if (!cancelByApp || !you) return;
    if (!owner.signedIn && !(await owner.signIn())) {
      setNote(P.signIn);
      return;
    }
    const asked = await askCancel(network, view.accountId, p.scheduleId, you);
    setNote(asked.ok ? P.cancelAsked : (P.cancelErrors[asked.error] ?? P.cancelFailed));
    setTimeout(refresh, 6_000);
  };

  return {
    you,
    wallet,
    signed,
    canSign,
    evmCanSign,
    canCancel: cancelSelf || cancelByApp,
    approve,
    cancel,
    note,
    signPhase: sign.phase,
    cancelPhase: remove.phase,
    busy: sign.busy || remove.busy || owner.pending,
    connected: active !== null,
    native: !!signer?.native,
  };
}

/** The proposer, as words and a face: an owner's account, or the Treasury agent with its decision. */
export function Proposer({ view, p, you }: { view: TreasuryView; p: ProposalView; you: string | null }) {
  if (p.agentId && view.agent && p.agentId === view.agent.id) {
    return (
      <span className="flex items-center gap-1.5 text-body-3 text-neutral2">
        {/* biome-ignore lint/performance/noImgElement: the agent's picture is served by our own route */}
        <img src={pictureUrl(view.agent)} alt="" className="size-5 rounded-full" />
        {p.decisionSeq !== null ? (
          <Link
            href={`/agents/${view.agent.id}/decisions/${p.decisionSeq}`}
            className="hover:text-neutral1 hover:underline"
          >
            {P.byAgent(view.agent.name, p.decisionSeq)}
          </Link>
        ) : (
          P.by(view.agent.name)
        )}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 text-body-3 text-neutral2">
      {p.agentId ? <Bot className="size-4" /> : <AccountAvatar seed={p.proposedBy} size={20} />}
      {P.by(who(p.proposedBy, you))}
    </span>
  );
}

/** Each owner as a face with a tick once signed. */
export function SignatureChips({ view, p }: { view: TreasuryView; p: ProposalView }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex -space-x-1.5">
        {view.owners.map((o) => {
          const did = p.signers.some((s) => s.accountId === o.accountId);
          return (
            <span key={o.accountId} className="relative" title={`${o.accountId}${did ? " ✓" : ""}`}>
              <AccountAvatar
                seed={o.accountId}
                size={24}
                className={cn("rounded-full ring-2 ring-surface1", !did && "opacity-40")}
              />
              {did ? (
                <span className="absolute -right-0.5 -bottom-0.5 flex size-3 items-center justify-center rounded-full bg-success text-white">
                  <Check className="size-2" strokeWidth={4} />
                </span>
              ) : null}
            </span>
          );
        })}
      </span>
      <span className="text-body-3 text-neutral2 tabular-nums">
        {P.signatures(p.signers.length, view.owners.length, view.threshold, p.state)}
      </span>
    </span>
  );
}

/**
 * How a settled proposal ended, in one line with its HashScan link; `link={false}` where the page lists both of the
 * proposal's links below it.
 */
export function Outcome({ view, p, link = true }: { view: TreasuryView; p: ProposalView; link?: boolean }) {
  const clock = useClock();
  const net: Network = view.net;
  if (p.state === "executed" && p.executedAtMs) {
    return (
      <span className="flex flex-wrap items-center gap-2 text-body-3 text-success">
        <Check className="size-4" /> {P.executed(clock.dateTime(p.executedAtMs))}
        {link && p.executedTs ? (
          <HashscanLink href={hashscanAt(net, p.executedTs)}>{P.executedTx(p.move.kind)}</HashscanLink>
        ) : null}
      </span>
    );
  }
  if (p.state === "failed") {
    return (
      <span className="flex items-center gap-2 text-body-3 text-critical">
        <CircleAlert className="size-4" /> {P.failed(failureCopy(p.result))}
      </span>
    );
  }
  if (p.state === "expired")
    return <span className="text-body-3 text-neutral2">{P.expired(clock.dateTime(p.expiresAtMs))}</span>;
  if (p.state === "cancelled") {
    return (
      <span className="text-body-3 text-neutral2">
        {P.cancelled(p.cancelledBy ?? holderName(view.cancelBy))}
      </span>
    );
  }
  return null;
}

/** One proposal in the treasury's list: the move, who proposed it, signatures, expiry, and what you can do. */
export function ProposalRow({ view, p }: { view: TreasuryView; p: ProposalView }) {
  const clock = useClock();
  const a = useProposalActions(view, p);
  const waiting = p.state === "waiting";
  const unknown = p.move.kind === "unknown";
  const more = stillNeeded(view, p);
  return (
    <li className="flex flex-col gap-3 border-surface3 border-b px-4 py-4 last:border-b-0 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1.5">
          {/* On a phone the state sits above the move, so the move's line gets the whole width. */}
          <span className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2">
            <span className={cn("shrink-0 rounded-8 px-1.5 text-button-4", STATE_TONE[p.state])}>
              {T.states[p.state]}
            </span>
            <Link
              href={`/treasury/${view.accountId}/${p.scheduleId}`}
              className={cn(
                "group inline-flex min-w-0 items-center gap-1 text-body-1 hover:underline",
                unknown ? "text-critical" : "text-neutral1",
              )}
            >
              {moveLine(p.move, (id) => who(id, a.you))}
              <ChevronRight className="size-4 shrink-0 text-neutral2 group-hover:text-neutral1" aria-hidden />
            </Link>
          </span>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Proposer view={view} p={p} you={a.you} />
            {waiting ? (
              <span className="flex items-center gap-1 text-body-3 text-neutral2">
                <Clock className="size-3.5" /> {P.expires(clock.dateTime(p.expiresAtMs))}
              </span>
            ) : null}
            <HashscanLink href={hashscanTx(view.net, p.createTx)}>
              {P.schedule} {p.scheduleId}
            </HashscanLink>
          </span>
          {unknown && p.move.kind === "unknown" ? (
            <span className="text-body-3 text-critical">{P.unknownWhy(p.move.why)}</span>
          ) : null}
        </div>
        <SignatureChips view={view} p={p} />
      </div>
      {waiting ? (
        <Actions view={view} p={p} a={a} more={more} unknown={unknown} />
      ) : (
        <Outcome view={view} p={p} />
      )}
    </li>
  );
}

export function Actions({
  view,
  p,
  a,
  more,
  unknown,
}: {
  view: TreasuryView;
  p: ProposalView;
  a: ReturnType<typeof useProposalActions>;
  more: number;
  unknown: boolean;
}) {
  if (!a.connected) return null;
  const holder = holderName(view.cancelBy);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {!a.canSign ? (
          <span className="text-body-3 text-neutral2">{P.notOwner}</span>
        ) : a.signed ? (
          <span className="flex items-center gap-1.5 text-body-3 text-success">
            <Check className="size-4" /> {P.signed(more)}
          </span>
        ) : unknown ? null : !a.native && !a.evmCanSign ? (
          <span className="text-body-3 text-neutral2">{T.new.nativeOnly}</span>
        ) : (
          <Button size="small" variant="branded" loading={a.busy} onClick={() => void a.approve()}>
            {P.approve}
          </Button>
        )}
        {a.canCancel ? (
          <Button size="small" emphasis="secondary" disabled={a.busy} onClick={() => void a.cancel()}>
            {P.cancel}
          </Button>
        ) : a.canSign ? (
          <span className="text-body-4 text-neutral2">{P.cancelKey(`${p.proposedBy} or ${holder}`)}</span>
        ) : null}
      </div>
      <FlowStatus phase={a.signPhase} wallet={a.wallet} onRetry={() => void a.approve()} />
      <FlowStatus phase={a.cancelPhase} wallet={a.wallet} onRetry={() => void a.cancel()} />
      {a.note ? <p className="text-body-3 text-neutral2">{a.note}</p> : null}
      {p.cancelAskedBy ? <p className="text-body-3 text-neutral2">{P.cancelAsked}</p> : null}
    </div>
  );
}
