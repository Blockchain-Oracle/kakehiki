"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ACTIVITY, PORTFOLIO } from "@/copy/web";
import { ActivityItem, ActivitySkeleton } from "@/flow/activity-row";
import { useActivity } from "@/flow/use-money-action";
import { formatHbar, formatUsd, formatUsdc, shortAddress } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Amount } from "@/kit/amount";
import { TokenLogo } from "@/kit/token-logo";
import { useHydrated } from "@/kit/use-hydrated";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import {
  type ActiveAccount,
  accountValue,
  useAccountSnapshot,
  useConnections,
  useHbarUsd,
} from "@/wallet/active-account";
import { ConnectBanner } from "./connect-banner";

const RECENT = 5;

/**
 * Portfolio's Overview: who, the total value, the tokens held with their value, and the latest activity with the way
 * to the rest. Positions with Collect and Get my stake back join it with markets; agents with S03.
 */
export function PortfolioOverview() {
  const hydrated = useHydrated();
  const { active, restoring } = useConnections();
  if (!hydrated) return <ActivitySkeleton count={3} />;
  if (!active)
    return restoring ? (
      <p className="text-body-2 text-neutral2">{PORTFOLIO.reconnecting}</p>
    ) : (
      <ConnectBanner />
    );
  return <Overview account={active} />;
}

function Overview({ account }: { account: ActiveAccount }) {
  const money = useMoney();
  const snapshot = useAccountSnapshot(account);
  const price = useHbarUsd();
  const data = snapshot.data;
  const accountId = data?.accountId ?? account.accountId;
  const { hbar, usdc, whbar, total } = accountValue(data, price.data);
  const usd = (dollars: number) => (price.data === undefined ? null : money(formatUsd(dollars)));

  const tokens = data
    ? [
        {
          symbol: "HBAR",
          amount: money(formatHbar(data.tinybars)),
          value: usd((hbar ?? 0) * (price.data ?? 0)),
        },
        data.usdc === null
          ? { symbol: "USDC", amount: null, value: null }
          : { symbol: "USDC", amount: money(formatUsdc(data.usdc)), value: money(formatUsd(usdc)) },
        ...(data.whbar
          ? [
              {
                symbol: "WHBAR",
                amount: money(formatHbar(data.whbar)),
                value: usd(whbar * (price.data ?? 0)),
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section>
        <div className="flex items-center gap-3">
          <AccountAvatar seed={accountId ?? account.evmAddress ?? account.key} size={40} />
          <span className="min-w-0 truncate font-mono text-subheading-1 text-neutral1">
            {accountId ?? shortAddress(account.evmAddress ?? "")}
          </span>
        </div>
        <p className="pt-6 text-body-3 text-neutral2">{PORTFOLIO.totalValue}</p>
        {snapshot.isError ? (
          <button
            type="button"
            onClick={() => void snapshot.refetch()}
            className="text-body-2 text-critical underline-offset-2 hover:underline"
          >
            {PORTFOLIO.readFailed}
          </button>
        ) : data === null ? (
          <>
            <Amount value={money(formatUsd(0))} className="block text-heading-1 text-neutral1" />
            <p className="text-body-3 text-neutral2">{PORTFOLIO.noAccount}</p>
          </>
        ) : total !== null ? (
          <Amount value={money(formatUsd(total))} className="block text-heading-1 text-neutral1" />
        ) : (
          <span aria-hidden className="mt-1 block h-14 w-48 animate-pulse rounded-16 bg-surface2" />
        )}

        <h2 className="pt-8 pb-2 text-subheading-1 text-neutral1">{PORTFOLIO.tokens}</h2>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-6 text-body-3 text-neutral2">
          <span className="pb-2">{PORTFOLIO.columns.token}</span>
          <span className="pb-2 text-right">{PORTFOLIO.columns.amount}</span>
          <span className="pb-2 text-right">{PORTFOLIO.columns.value}</span>
          {data === undefined
            ? ["a", "b"].map((key) => (
                <span
                  key={key}
                  aria-hidden
                  className="col-span-3 my-2 h-10 animate-pulse rounded-12 bg-surface2"
                />
              ))
            : tokens.map((token) => (
                <div
                  key={token.symbol}
                  className="col-span-3 grid grid-cols-subgrid items-center border-t border-surface3 py-3"
                >
                  <span className="flex items-center gap-3 text-body-2 text-neutral1">
                    <TokenLogo symbol={token.symbol} className="size-8" />
                    {token.symbol}
                  </span>
                  <span className="text-right text-body-2 text-neutral1 tabular-nums">
                    {token.amount ?? <span className="text-body-3 text-neutral2">{PORTFOLIO.cantHold}</span>}
                  </span>
                  <span className="text-right text-body-2 text-neutral2 tabular-nums">
                    {token.value ?? "–"}
                  </span>
                </div>
              ))}
        </div>
      </section>

      <RecentActivity accountId={accountId} resolving={!accountId && data === undefined} />
    </div>
  );
}

function RecentActivity({ accountId, resolving }: { accountId: string | null; resolving: boolean }) {
  const { network } = useDeviceSettings();
  const activity = useActivity(network, accountId, RECENT);
  const rows = activity.data?.activity;
  return (
    <section>
      <h2 className="pb-2 text-subheading-1 text-neutral1">{PORTFOLIO.latest}</h2>
      {resolving ? (
        <ActivitySkeleton count={RECENT} />
      ) : !accountId ? (
        <p className="text-body-3 text-neutral2">{ACTIVITY.emptyBody}</p>
      ) : activity.isError ? (
        <button
          type="button"
          onClick={() => void activity.refetch()}
          className="min-h-10 text-body-3 text-critical underline-offset-2 hover:underline"
        >
          {ACTIVITY.loadFailed} · {ACTIVITY.retry}
        </button>
      ) : rows === undefined ? (
        <ActivitySkeleton count={RECENT} />
      ) : rows.length === 0 ? (
        <p className="text-body-3 text-neutral2">{ACTIVITY.emptyBody}</p>
      ) : (
        <div className="flex flex-col">
          {rows.map((row) => (
            <ActivityItem key={row.clientRef} row={row} network={network} />
          ))}
        </div>
      )}
      <Link
        href="/portfolio/activity"
        className="-mx-2 mt-2 inline-flex min-h-10 items-center gap-2 rounded-12 px-2 text-body-2 text-accent1-ink hover:bg-surface2 [&_svg]:size-4"
      >
        {ACTIVITY.seeAll}
        <ArrowRight />
      </Link>
    </section>
  );
}
