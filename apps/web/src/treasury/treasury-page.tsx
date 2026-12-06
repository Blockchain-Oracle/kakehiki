"use client";

import { NETWORK_NAMES } from "@kakehiki/core";
import { ArrowDownLeft, Bot, FilePen, KeyRound, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { pictureUrl } from "@/agents/api";
import { useClock } from "@/clock/use-clock";
import { TREASURY_AGENT_COPY as TA } from "@/copy/jobs";
import { TREASURY_COPY as T } from "@/copy/treasury";
import { formatHbar, formatUsdc, formatUsdRounded } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Button, ButtonLink } from "@/kit/button";
import { CopyButton } from "@/kit/copy-button";
import { HashscanLink } from "@/kit/hashscan-link";
import { QrCode } from "@/kit/qr-code";
import { Modal } from "@/kit/sheet";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { TokenLogo } from "@/kit/token-logo";
import { useDeviceSettings } from "@/settings/store";
import { hashscanAccount, hashscanTx } from "@/wallet/sign";
import { type TreasuryView, useTreasury } from "./api";
import { bandOf, FMT, holderName, holdingsOf, usdcShare, waitingFirst, who } from "./model";
import { ProposalRow } from "./proposal-row";
import { ProposeModal } from "./propose-modal";
import { useTreasurySigner } from "./use-signer";

/** `/treasury/<0.0.x>`: balances, proposals (waiting first), owners, history, and its Treasury agent. */
export function TreasuryPage({ account }: { account: string }) {
  const { network } = useDeviceSettings();
  const query = useTreasury(network, account);
  const { active, signer } = useTreasurySigner(network);
  const [proposing, setProposing] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const view = query.data;
  const you = active?.accountId ?? null;

  if (query.isError && view === undefined) {
    return <RetryNote text={T.page.readFailed} onRetry={() => void query.refetch()} />;
  }
  if (view === undefined) return <RowsSkeleton label={T.title} count={6} />;
  if (view === null) {
    return (
      <div className="flex flex-col items-start gap-4">
        <EmptyNote title={T.page.notFound} body={T.page.notFoundBody} />
        <ButtonLink href="/treasury" emphasis="secondary">
          {T.title}
        </ButtonLink>
      </div>
    );
  }

  const isOwner = view.owners.some((o) => o.accountId === you);
  const { waiting, settled } = waitingFirst(view.proposals);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link href="/treasury" className="text-body-3 text-neutral2 hover:text-neutral1">
          {T.title}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <AccountAvatar seed={view.accountId} size={48} />
            <div className="flex min-w-0 flex-col">
              <h1 className="break-words text-heading-3 text-neutral1">{view.name}</h1>
              <span className="flex flex-wrap items-center gap-x-3 text-body-3 text-neutral2">
                <span className="whitespace-nowrap tabular-nums">{view.accountId}</span>
                <span className="flex items-center gap-1 whitespace-nowrap">
                  <KeyRound className="size-3.5" /> {T.page.threshold(view.threshold, view.owners.length)}
                </span>
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button emphasis="secondary" onClick={() => setReceiving(true)}>
              <ArrowDownLeft className="size-4" /> {isOwner ? T.page.receive : T.page.sendTo}
            </Button>
            {isOwner ? (
              <Button variant="branded" disabled={!signer?.native} onClick={() => setProposing(true)}>
                <FilePen className="size-4" /> {T.page.propose}
              </Button>
            ) : null}
          </div>
        </div>
        {isOwner && signer && !signer.native ? (
          <p className="text-body-3 text-neutral2">{T.new.nativeOnly}</p>
        ) : null}
        {!isOwner ? (
          <p className="text-body-3 text-neutral2">
            {T.page.viewer(view.threshold, view.owners.length)}{" "}
            <Link href="/treasury/new" className="text-accent1-ink hover:underline">
              {T.page.makeOwn}
            </Link>
          </p>
        ) : null}
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Balances
            view={view}
            band={view.agent?.state === "stopped" ? null : bandOf(view.agent?.treasury)}
          />
          <section aria-label={T.page.proposals} className="flex flex-col gap-3">
            <h2 className="flex items-center gap-2 text-subheading-1 text-neutral1">
              {T.page.proposals}
              {waiting.length ? (
                <span className="rounded-8 bg-accent2 px-1.5 text-button-4 text-accent1-ink">
                  {T.page.waitingCount(waiting.length)}
                </span>
              ) : null}
            </h2>
            {waiting.length === 0 ? (
              <div className="rounded-20 border border-surface3 p-5">
                <EmptyNote title={T.page.noProposals} body={isOwner ? T.page.noProposalsBody : undefined} />
              </div>
            ) : (
              <ul className="overflow-hidden rounded-20 border border-surface3">
                {waiting.map((p) => (
                  <ProposalRow key={p.scheduleId} view={view} p={p} />
                ))}
              </ul>
            )}
          </section>
          <section aria-label={T.page.history} className="flex flex-col gap-3">
            <h2 className="text-subheading-1 text-neutral1">{T.page.history}</h2>
            {settled.length === 0 ? (
              <p className="text-body-3 text-neutral2">{T.page.noHistory}</p>
            ) : (
              <ul className="overflow-hidden rounded-20 border border-surface3">
                {settled.map((p) => (
                  <ProposalRow key={p.scheduleId} view={view} p={p} />
                ))}
              </ul>
            )}
          </section>
        </div>
        <div className="flex flex-col gap-4">
          <Owners view={view} you={you} />
          <AgentCard view={view} isOwner={isOwner} />
          <AccountCard view={view} />
        </div>
      </div>

      {proposing && signer && active ? (
        <ProposeModal view={view} signer={signer} onClose={() => setProposing(false)} />
      ) : null}
      <Modal
        open={receiving}
        onOpenChange={setReceiving}
        title={T.receive.title}
        description={T.receive.body}
      >
        <div className="flex flex-col items-center gap-4 pb-2">
          <QrCode value={view.accountId} label={view.accountId} size={200} />
          <CopyButton value={view.accountId} label={T.page.account} copiedLabel="Copied" look="ghost">
            <span className="tabular-nums">{view.accountId}</span>
          </CopyButton>
          <p className="text-body-4 text-neutral2">{T.receive.only(NETWORK_NAMES[view.net])}</p>
        </div>
      </Modal>
    </div>
  );
}

/**
 * The treasury's HBAR and USDC with their dollar values, and the USDC share as a bar; with `band`, its Treasury
 * agent's target ± drift drawn over it (the agent's tab and this page show the same mix).
 */
export function Balances({ view, band }: { view: TreasuryView; band?: { lo: number; hi: number } | null }) {
  const v = holdingsOf(view.balances);
  const price = view.balances.usdPerHbar;
  const share = usdcShare(view.balances);
  const rows = [
    {
      symbol: "HBAR",
      amount: formatHbar(BigInt(view.balances.tinybars)),
      usd: price === null ? null : v.hbar * price,
    },
    {
      symbol: "USDC",
      amount: view.balances.usdcUnits ? formatUsdc(BigInt(view.balances.usdcUnits)) : "0.00",
      usd: v.usdc,
    },
  ];
  return (
    <section
      aria-label={T.page.balances}
      className="flex flex-col gap-3 rounded-20 border border-surface3 p-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col">
          <span className="text-body-3 text-neutral2">{T.page.total}</span>
          <span className="text-heading-3 text-neutral1 tabular-nums">
            {v.usd === null ? `${FMT.hbar(v.hbar)} HBAR` : formatUsdRounded(v.usd)}
          </span>
        </div>
        {share !== null ? (
          <div className="flex min-w-48 flex-col gap-1">
            <span className="text-right text-body-4 text-neutral2">{T.page.mix(share)}</span>
            <span className="relative flex h-2 overflow-hidden rounded-full bg-surface3">
              <span className="h-full bg-accent1" style={{ width: `${Math.min(100, share)}%` }} />
              {band ? (
                <span
                  aria-hidden
                  className="absolute inset-y-0 border-success border-x-2 bg-success/25"
                  style={{ left: `${band.lo}%`, width: `${Math.max(0, band.hi - band.lo)}%` }}
                />
              ) : null}
            </span>
            {band ? (
              <span className="text-right text-body-4 text-neutral2">{TA.home.band(band.lo, band.hi)}</span>
            ) : null}
          </div>
        ) : null}
      </div>
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li
            key={r.symbol}
            className="flex items-center gap-3 border-surface3 border-t py-3 first:border-t-0"
          >
            <TokenLogo symbol={r.symbol} className="size-8" />
            <span className="flex-1 text-body-2 text-neutral1">{r.symbol}</span>
            <span className="flex flex-col items-end">
              <span className="text-body-2 text-neutral1 tabular-nums">{r.amount}</span>
              {r.usd !== null ? (
                <span className="text-body-4 text-neutral2 tabular-nums">{formatUsdRounded(r.usd)}</span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Owners({ view, you }: { view: TreasuryView; you: string | null }) {
  return (
    <section aria-label={T.page.owners} className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
      <h2 className="text-subheading-2 text-neutral1">{T.page.owners}</h2>
      <ul className="flex flex-col gap-2.5">
        {view.owners.map((o) => (
          <li key={o.accountId} className="flex items-center gap-3">
            <AccountAvatar seed={o.accountId} size={32} />
            <span className="flex min-w-0 flex-col">
              <span className="text-body-2 text-neutral1 tabular-nums">
                {o.accountId}
                {o.accountId === you ? (
                  <span className="text-neutral2"> · {who(o.accountId, you)}</span>
                ) : null}
              </span>
              <span className="text-body-4 text-neutral2">
                {o.keyType === "ED25519" ? "Ed25519" : "ECDSA"}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1 border-surface3 border-t pt-3 text-body-3 text-neutral2">
        <span className="flex items-center gap-1.5 text-neutral1">
          <KeyRound className="size-4 text-neutral2" /> {T.page.threshold(view.threshold, view.owners.length)}
        </span>
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-4" /> {T.page.cancelHolder(holderName(view.cancelBy))}
        </span>
      </div>
    </section>
  );
}

function AgentCard({ view, isOwner }: { view: TreasuryView; isOwner: boolean }) {
  const agent = view.agent;
  return (
    <section
      aria-label={T.page.agent.title}
      className="flex flex-col gap-3 rounded-20 border border-surface3 p-5"
    >
      <h2 className="text-subheading-2 text-neutral1">{T.page.agent.title}</h2>
      {agent ? (
        <Link
          href={`/agents/${agent.id}`}
          className="flex items-center gap-3 rounded-16 p-1 hover:bg-surface2"
        >
          {/* biome-ignore lint/performance/noImgElement: the agent's picture is served by our own route */}
          <img src={pictureUrl(agent)} alt="" className="size-10 rounded-full" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-body-2 text-neutral1">{agent.name}</span>
            <span className="text-body-4 text-neutral2">
              {agent.treasury
                ? T.page.agent.line(agent.treasury.targetUsdcPct, agent.treasury.driftPct)
                : agent.state}
            </span>
          </span>
        </Link>
      ) : (
        <>
          <p className="flex flex-col gap-0.5 text-body-3">
            <span className="flex items-center gap-2 text-neutral1">
              <Bot className="size-4 shrink-0" /> {T.page.agent.none}
            </span>
            <span className="text-neutral2">{T.page.agent.noneBody}</span>
          </p>
          {isOwner ? (
            <ButtonLink
              href={`/agents/new?kind=treasury&treasury=${view.accountId}`}
              emphasis="secondary"
              size="small"
            >
              {T.page.agent.make}
            </ButtonLink>
          ) : null}
        </>
      )}
    </section>
  );
}

function AccountCard({ view }: { view: TreasuryView }) {
  const clock = useClock();
  return (
    <section
      aria-label={T.page.account}
      className="flex flex-col gap-2 rounded-20 border border-surface3 p-5 text-body-3"
    >
      <h2 className="text-subheading-2 text-neutral1">{T.page.account}</h2>
      <HashscanLink href={hashscanAccount(view.net, view.accountId)}>{view.accountId}</HashscanLink>
      <HashscanLink href={hashscanTx(view.net, view.createTx)}>
        {T.page.created(clock.dateTime(view.createdAtMs))}
      </HashscanLink>
    </section>
  );
}
