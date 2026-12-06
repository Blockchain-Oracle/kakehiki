"use client";

import { Bot, KeyRound, Plus } from "lucide-react";
import Link from "next/link";
import { TREASURY_COPY as T } from "@/copy/treasury";
import { PORTFOLIO } from "@/copy/web";
import { formatUsdRounded } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Button, ButtonLink } from "@/kit/button";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { useDeviceSettings } from "@/settings/store";
import { useShell } from "@/shell/shell-state";
import { useConnections } from "@/wallet/active-account";
import { type TreasuryCard, useTreasuries } from "./api";
import { FMT, holdingsOf } from "./model";

/** `/treasury`: the treasuries the connected account holds a seat in, or, for a visitor, what a treasury is. */
export function TreasuryList() {
  const { network } = useDeviceSettings();
  const { active, restoring } = useConnections();
  const account = active?.accountId ?? null;
  const list = useTreasuries(network, account);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-heading-2 text-neutral1">{T.title}</h1>
          <p className="max-w-[640px] text-body-2 text-neutral2">{T.sub}</p>
        </div>
        {account ? (
          <ButtonLink href="/treasury/new" variant="branded">
            <Plus className="size-4" /> {T.create}
          </ButtonLink>
        ) : null}
      </header>
      {restoring ? (
        <RowsSkeleton label={T.list.heading} count={3} />
      ) : !account ? (
        <Visitor list={list} />
      ) : list.isError && !list.data ? (
        <RetryNote text={T.list.readFailed} onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <RowsSkeleton label={T.list.heading} count={3} />
      ) : list.data.length === 0 ? (
        <div className="flex flex-col items-start gap-4 rounded-20 border border-surface3 p-6">
          <EmptyNote title={T.list.empty} body={T.list.emptyBody} />
          <ButtonLink href="/treasury/new" variant="branded">
            <Plus className="size-4" /> {T.create}
          </ButtonLink>
        </div>
      ) : (
        <section aria-label={T.list.heading} className="flex flex-col gap-3">
          <h2 className="text-subheading-1 text-neutral1">{T.list.heading}</h2>
          <ul className="overflow-hidden rounded-20 border border-surface3">
            {list.data.map((t) => (
              <TreasuryRow key={t.accountId} card={t} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function TreasuryRow({ card }: { card: TreasuryCard }) {
  const v = holdingsOf(card.balances);
  return (
    <li className="border-surface3 border-b last:border-b-0">
      <Link
        href={`/treasury/${card.accountId}`}
        className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4 transition-colors hover:bg-surface2 sm:px-5"
      >
        <span className="flex min-w-0 flex-1 basis-56 items-center gap-3">
          <AccountAvatar seed={card.accountId} size={40} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-subheading-2 text-neutral1">{card.name}</span>
            <span className="text-body-3 text-neutral2 tabular-nums">{card.accountId}</span>
          </span>
        </span>
        <span className="flex w-36 flex-col">
          <span className="text-body-4 text-neutral2">{T.list.columns.balance}</span>
          <span className="text-body-2 text-neutral1 tabular-nums">
            {v.usd === null ? `${FMT.hbar(v.hbar)} HBAR` : formatUsdRounded(v.usd)}
          </span>
        </span>
        <span className="flex w-24 flex-col">
          <span className="text-body-4 text-neutral2">{T.list.columns.owners}</span>
          <span className="flex items-center gap-1 text-body-2 text-neutral1 tabular-nums">
            <KeyRound className="size-3.5 text-neutral2" /> {T.list.of(card.threshold, card.owners)}
          </span>
        </span>
        <span className="flex w-36 flex-col">
          <span className="text-body-4 text-neutral2">{T.list.columns.waiting}</span>
          <span className="flex items-center gap-2 text-body-2 text-neutral1">
            {T.list.waiting(card.waiting)}
            {card.needsYou > 0 ? (
              <span className="rounded-8 bg-accent2 px-1.5 text-button-4 text-accent1-ink">
                {T.list.needsYou(card.needsYou)}
              </span>
            ) : null}
          </span>
        </span>
        {card.agentId ? <Bot aria-label={T.page.agent.title} className="size-4 text-neutral2" /> : null}
      </Link>
    </li>
  );
}

/** A visitor: one line on getting started, then the treasuries listed on this network, each one to open. */
function Visitor({ list }: { list: ReturnType<typeof useTreasuries> }) {
  const { openPanel } = useShell();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-start gap-4 rounded-20 border border-surface3 p-5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-subheading-2 text-neutral1">{T.visitor.title}</p>
          <p className="pt-1 text-body-3 text-neutral2">{T.visitor.body}</p>
        </div>
        <Button variant="branded" onClick={() => openPanel()}>
          {PORTFOLIO.getStarted}
        </Button>
      </div>
      <section aria-label={T.visitor.recent} className="flex flex-col gap-3">
        <h2 className="text-subheading-1 text-neutral1">{T.visitor.recent}</h2>
        {list.isError && !list.data ? (
          <RetryNote text={T.list.readFailed} onRetry={() => void list.refetch()} />
        ) : !list.data ? (
          <RowsSkeleton label={T.visitor.recent} count={2} />
        ) : list.data.length === 0 ? (
          <EmptyNote title={T.visitor.none} />
        ) : (
          <ul className="overflow-hidden rounded-20 border border-surface3">
            {list.data.map((t) => (
              <TreasuryRow key={t.accountId} card={t} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
