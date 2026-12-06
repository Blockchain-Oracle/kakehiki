"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { ACTIVITY, PORTFOLIO } from "@/copy/web";
import { ActivityItem, ActivitySkeleton } from "@/flow/activity-row";
import { useActivity } from "@/flow/use-money-action";
import { formatHbar, formatUsd, formatUsdc, shortAddress } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { Amount } from "@/kit/amount";
import { SpanTabs } from "@/kit/span-tabs";
import { RetryNote } from "@/kit/states";
import { TokenLogo } from "@/kit/token-logo";
import { useHydrated } from "@/kit/use-hydrated";
import { AccountNeedsYou } from "@/markets/needs-you-strip";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import {
  type ActiveAccount,
  accountValue,
  useAccountSnapshot,
  useConnections,
  useHbarUsd,
} from "@/wallet/active-account";
import { VALUE_RANGES, type ValuePoint, type ValueRange, valueChange } from "@/wallet/value";
import { OverviewAgents } from "./agents-tab";
import { ConnectBanner } from "./connect-banner";
import { useValueHistory, withNow } from "./use-value-history";
import { ValueChange } from "./value-change";
import { ValueChart } from "./value-chart";

const RECENT = 5;

/**
 * Portfolio's Overview: who, the total value with how it moved, its chart over 1D · 1W · All, what needs the person
 * (Collect all, stakes to get back), the tokens held with their value, your agents (result and budget left today), and
 * the latest activity with the way to the rest. `?collect=all` (a winnings push) brings Collect all into view.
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

/**
 * `?collect=all` (a winnings push, "While you were away"): once the Needs you strip has drawn, scroll it into view and
 * put the keyboard on its first action, so collecting is one tap.
 */
function useCollectFocus() {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("collect") !== "all") return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const button = document.querySelector<HTMLButtonElement>("#needs-you button");
      if (button || tries > 40) window.clearInterval(timer);
      if (!button) return;
      document.getElementById("needs-you")?.scrollIntoView({ block: "center", behavior: "smooth" });
      button.focus({ preventScroll: true });
    }, 250);
    return () => window.clearInterval(timer);
  }, []);
}

function Overview({ account }: { account: ActiveAccount }) {
  useCollectFocus();
  const clock = useClock();
  const money = useMoney();
  const { network } = useDeviceSettings();
  const snapshot = useAccountSnapshot(account);
  const price = useHbarUsd();
  const data = snapshot.data;
  const accountId = data?.accountId ?? account.accountId;
  const { hbar, usdc, whbar, total } = accountValue(data, price.data);
  const [range, setRange] = useState<ValueRange>("1D");
  const [hovered, setHovered] = useState<ValuePoint | null>(null);
  const history = useValueHistory(network, accountId, range);
  // The line ends at the total above it, read when the balances were.
  const line = withNow(history.data?.points ?? [], total, snapshot.dataUpdatedAt);
  const change = valueChange(line, total);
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
          <>
            <Amount
              value={money(formatUsd(hovered?.usd ?? total))}
              className="block text-heading-1 text-neutral1"
            />
            {hovered ? (
              <p className="text-body-3 text-neutral2 tabular-nums">{clock.dateTime(hovered.ms)}</p>
            ) : (
              <ValueChange change={line.length > 1 ? change : null} over={PORTFOLIO.over[range]} />
            )}
          </>
        ) : (
          <span aria-hidden className="mt-1 block h-14 w-48 animate-pulse rounded-16 bg-skeleton" />
        )}

        <ValueOverTime
          history={history}
          line={line}
          range={range}
          onRange={(next) => {
            setHovered(null);
            setRange(next);
          }}
          onHover={setHovered}
        />

        <div id="needs-you" className="scroll-mt-24">
          <AccountNeedsYou net={network} account={account} className="mt-6" />
        </div>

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
                  className="col-span-3 my-2 h-10 animate-pulse rounded-12 bg-skeleton"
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

      <div>
        <OverviewAgents net={network} account={account} />
        <RecentActivity accountId={accountId} resolving={!accountId && data === undefined} />
      </div>
    </div>
  );
}

/** The value chart under the total, its span below it; a quiet box while it loads, and why when it can't show. */
function ValueOverTime({
  history,
  line,
  range,
  onRange,
  onHover,
}: {
  history: ReturnType<typeof useValueHistory>;
  line: readonly ValuePoint[];
  range: ValueRange;
  onRange: (range: ValueRange) => void;
  onHover: (point: ValuePoint | null) => void;
}) {
  const money = useMoney();
  const first = line[0];
  const last = line.at(-1);
  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="h-44">
        {history.isError && line.length < 2 ? (
          <RetryNote fill text={PORTFOLIO.chartFailed} onRetry={() => void history.refetch()} />
        ) : history.data === undefined ? (
          <div
            role="status"
            aria-label={PORTFOLIO.totalValue}
            className="size-full animate-pulse rounded-16 bg-skeleton"
          />
        ) : first && last && line.length > 1 ? (
          <ValueChart
            points={line}
            dim={history.isPlaceholderData}
            onHover={onHover}
            className="h-full"
            label={PORTFOLIO.chartLabel(
              PORTFOLIO.over[range],
              money(formatUsd(first.usd)),
              money(formatUsd(last.usd)),
            )}
          />
        ) : (
          <p className="flex size-full items-center justify-center rounded-16 border border-dashed border-surface3 px-6 text-center text-body-3 text-neutral2">
            {PORTFOLIO.chartYoung}
          </p>
        )}
      </div>
      <SpanTabs
        value={range}
        onValueChange={onRange}
        options={VALUE_RANGES.map((value) => ({ value, label: PORTFOLIO.ranges[value] }))}
        label={PORTFOLIO.rangeLabel}
      />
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
