"use client";

import { useBorrow } from "@/borrow/api";
import { GuardianCard, History, ownerOf, PositionCard } from "@/borrow/borrow-page";
import { PORTFOLIO } from "@/copy/web";
import { ButtonLink } from "@/kit/button";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { useHydrated } from "@/kit/use-hydrated";
import { useDeviceSettings } from "@/settings/store";
import { type ActiveAccount, useConnections } from "@/wallet/active-account";
import { ConnectBanner } from "./connect-banner";

const B = PORTFOLIO.borrow;

/**
 * Portfolio → Borrow (surfaces/web.md, Portfolio): this wallet's loan on the network's market, read the way the Borrow
 * page reads it, with its guardian and its history. Changing it happens on Borrow, one click away.
 */
export function BorrowTab() {
  const hydrated = useHydrated();
  const { active, restoring } = useConnections();
  if (!hydrated) return <RowsSkeleton count={3} label={PORTFOLIO.tabs.borrow} />;
  if (!active)
    return restoring ? (
      <p className="text-body-2 text-neutral2">{PORTFOLIO.reconnecting}</p>
    ) : (
      <ConnectBanner />
    );
  return <Loan account={active} />;
}

function Loan({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const owner = ownerOf(account);
  const query = useBorrow(network, owner);
  if (!owner || query.isPending) return <RowsSkeleton count={3} label={PORTFOLIO.tabs.borrow} />;
  if (query.isError || !query.data)
    return <RetryNote text={B.readFailed} onRetry={() => void query.refetch()} />;
  const view = query.data;
  const p = view.position;
  if (!view.market || !p || (p.collateralHbar <= 0 && p.debtUsd <= 0))
    return (
      <div className="flex flex-col items-start gap-3">
        <EmptyNote title={B.empty} body={B.emptyBody} className="w-full" />
        <ButtonLink href="/borrow" variant="branded" size="medium">
          {B.open}
        </ButtonLink>
      </div>
    );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <ButtonLink href="/borrow" emphasis="secondary" size="small">
          {B.manage}
        </ButtonLink>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <PositionCard view={view} onAction={null} />
        <GuardianCard view={view} network={network} hasDebt={p.debtUsd > 0} readOnly={false} />
      </div>
      <History view={view} network={network} owner={owner} mine />
    </div>
  );
}
