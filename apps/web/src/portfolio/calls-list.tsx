"use client";

import type { Network } from "@kakehiki/core";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { CALLS, MARKETS, PORTFOLIO } from "@/copy/web";
import { Button, ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { useHydrated } from "@/kit/use-hydrated";
import { useNow } from "@/live/clock";
import { AssetLogo } from "@/markets/asset-logo";
import { callLine, strikeOf } from "@/markets/call-line";
import { CollectTo } from "@/markets/collect-to";
import { formatUsdc } from "@/markets/format";
import { seriesHref } from "@/markets/model";
import { NeedsYouStrip } from "@/markets/needs-you-strip";
import { type PositionState, positionState } from "@/markets/position-model";
import { ProofSheet } from "@/markets/proof-sheet";
import { ShareCall } from "@/markets/share-call";
import { Stamp } from "@/markets/stamp";
import { useCollect } from "@/markets/use-collect";
import { type MyCalls, type MyPosition, myCallsKey, ownersOf, useMyCalls } from "@/markets/use-my-calls";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import { type ActiveAccount, useAccountSnapshot, useConnections } from "@/wallet/active-account";
import type { AccountSnapshot } from "@/wallet/mirror";
import { ConnectBanner } from "./connect-banner";

type Filter = keyof typeof CALLS.filters;
const FILTERS: readonly Filter[] = ["all", "open", "won", "lost", "sold", "refunded"];
const FILTER_OF: Record<PositionState["kind"], Exclude<Filter, "all">> = {
  next: "open",
  live: "open",
  selling: "open",
  waiting: "open",
  stuck: "open",
  won: "won",
  claimable: "won",
  lost: "lost",
  sold: "sold",
  voided: "refunded",
  refunded: "refunded",
};

type Page = MyCalls & { next: number | null };

/**
 * Portfolio's Calls: what needs you first (Collect all, Get my stake back, a payment waiting), then every call the
 * account made, newest first, a page at a time as you scroll, filtered by how it ended; each row links to its series,
 * says where it stands with the same words as the series page, and carries its one action, Proof and Share.
 */
export function CallsList() {
  const hydrated = useHydrated();
  const { active, restoring } = useConnections();
  if (!hydrated) return <RowsSkeleton count={6} />;
  if (!active)
    return restoring ? (
      <p className="text-body-2 text-neutral2">{PORTFOLIO.reconnecting}</p>
    ) : (
      <ConnectBanner />
    );
  return <Calls account={active} />;
}

function Calls({ account }: { account: ActiveAccount }) {
  const { network: net } = useDeviceSettings();
  const snapshot = useAccountSnapshot(account);
  const owners = ownersOf(account, snapshot.data);
  const nowMs = useNow(0);
  const recent = useMyCalls(net, owners);
  const pages = useInfiniteQuery({
    queryKey: [...myCallsKey(net, owners), "all"],
    queryFn: async ({ pageParam }): Promise<Page> => {
      const before = pageParam === null ? "" : `&before=${pageParam}`;
      const response = await fetch(`/api/market/mine?net=${net}&owners=${owners.join(",")}&all=1${before}`);
      if (!response.ok) throw new Error(`calls ${response.status}`);
      return (await response.json()) as Page;
    },
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next,
    enabled: owners.length > 0,
    staleTime: 5_000,
  });
  const [filter, setFilter] = useState<Filter>("all");

  // The pages, with the fresher reading of any call `useMyCalls` also holds (it's read again as the chain moves),
  // and calls made since the first page was read on top.
  const fresh = new Map((recent.data?.positions ?? []).map((p) => [p.id, p]));
  const paged = pages.data?.pages.flatMap((page) => page.positions) ?? [];
  const top = paged.reduce((max, p) => Math.max(max, p.id), 0);
  const all = [
    ...(recent.data?.positions ?? []).filter((p) => p.id > top),
    ...paged.map((p) => fresh.get(p.id) ?? p),
  ].sort((a, b) => b.id - a.id);
  const rows = all
    .map((p) => ({ p, state: positionState(p, nowMs) }))
    .filter(({ state }) => filter === "all" || FILTER_OF[state.kind] === filter);

  const loading = owners.length === 0 || pages.isPending;

  return (
    <div className="flex flex-col gap-6">
      <NeedsYouStrip
        net={net}
        account={account}
        snapshot={snapshot.data}
        positions={recent.data?.positions ?? []}
        nowMs={nowMs}
      />

      <div>
        <div
          role="toolbar"
          aria-label={CALLS.title}
          className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
        >
          {FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => setFilter(option)}
              className={cn(
                "min-h-9 shrink-0 rounded-full border px-3 text-button-3 transition-colors",
                filter === option
                  ? "border-neutral1 bg-surface2 text-neutral1"
                  : "border-surface3 text-neutral2 hover:bg-surface2 hover:text-neutral1",
              )}
            >
              {CALLS.filters[option]}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_6rem_minmax(0,1fr)] gap-4 border-b border-surface3 px-2 pb-2 text-body-4 text-neutral2 max-md:hidden">
          <span>{CALLS.columns.call}</span>
          <span>{CALLS.columns.standing}</span>
          <span>{CALLS.columns.called}</span>
          <span />
        </div>

        {pages.isError ? (
          <button
            type="button"
            onClick={() => void pages.refetch()}
            className="min-h-12 text-body-2 text-critical underline-offset-2 hover:underline"
          >
            {CALLS.loadFailed}
          </button>
        ) : snapshot.data === null ? (
          <p className="py-12 text-center text-body-2 text-neutral2">{PORTFOLIO.noAccount}</p>
        ) : loading ? (
          <RowsSkeleton count={6} />
        ) : rows.length === 0 && !pages.hasNextPage ? (
          <div className="py-12 text-center">
            <p className="text-subheading-1 text-neutral1">
              {filter === "all" ? CALLS.empty : CALLS.emptyFiltered}
            </p>
            <p className="pt-1 text-body-3 text-neutral2">{CALLS.emptyBody}</p>
            {filter === "all" ? (
              <ButtonLink href="/" variant="branded" size="small" className="mt-4">
                {CALLS.browse}
              </ButtonLink>
            ) : null}
          </div>
        ) : (
          <CallRows net={net} account={account} snapshot={snapshot.data} rows={rows} nowMs={nowMs} />
        )}

        {pages.hasNextPage ? (
          <MoreSentinel
            loading={pages.isFetchingNextPage}
            onVisible={() => {
              if (!pages.isFetchingNextPage) void pages.fetchNextPage();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function CallRows({
  net,
  account,
  snapshot,
  rows,
  nowMs,
}: {
  net: Network;
  account: ActiveAccount;
  snapshot: AccountSnapshot | null | undefined;
  rows: { p: MyPosition; state: PositionState }[];
  nowMs: number;
}) {
  const clock = useClock();
  const money = useMoney();
  const collect = useCollect({ net, account, snapshot });
  const [busyId, setBusyId] = useState<number | null>(null);
  const [collectTo, setCollectTo] = useState<bigint | null>(null);
  const [sharing, setSharing] = useState<MyPosition | null>(null);
  const [proofOf, setProofOf] = useState<MyPosition | null>(null);
  const claimOwed = rows.reduce(
    (sum, { state }) => (state.kind === "claimable" ? sum + state.amount : sum),
    BigInt(0),
  );
  const run = async (p: MyPosition, go: () => Promise<boolean>) => {
    setBusyId(p.id);
    try {
      await go();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <ul className="flex flex-col">
        {rows.map(({ p, state }) => {
          const up = p.side === "up";
          const said = callLine(p, state, { net, nowMs, clock, money, acceptsUsdc: snapshot?.usdc != null });
          const busy = busyId === p.id;
          const label = `${p.asset} ${clock.window(p.startMs, p.endMs)}`;
          let action: React.ReactNode = null;
          if (state.kind === "live" && said.sellable) {
            action = (
              <ButtonLink href={seriesHref(p.asset, p.cadence)} size="small" emphasis="secondary">
                {CALLS.sellOnSeries}
              </ButtonLink>
            );
          } else if (state.kind === "won" && !state.paid && !state.paying) {
            action = (
              <Button
                size="small"
                variant="branded"
                loading={busy}
                disabled={collect.busy}
                onClick={() => void run(p, () => collect.collect([p], "collect", state.amount, label))}
              >
                {CALLS.collect(money(formatUsdc(state.amount)))}
              </Button>
            );
          } else if (state.kind === "voided") {
            action = (
              <Button
                size="small"
                variant="branded"
                loading={busy}
                disabled={collect.busy}
                onClick={() => void run(p, () => collect.collect([p], "stake-back", state.amount, label))}
              >
                {CALLS.stakeBack}
              </Button>
            );
          } else if (state.kind === "stuck") {
            action = (
              <Button
                size="small"
                variant="branded"
                loading={busy}
                disabled={collect.busy}
                onClick={() => void run(p, () => collect.collect([p], "collect", BigInt(p.payout), label))}
              >
                {CALLS.finish}
              </Button>
            );
          } else if (state.kind === "claimable") {
            action = (
              <>
                {snapshot?.usdc != null && state.code !== 165 ? (
                  <Button
                    size="small"
                    variant="branded"
                    loading={busy}
                    disabled={collect.busy}
                    onClick={() =>
                      void run(p, async () =>
                        collect.self
                          ? collect.claim(collect.self, claimOwed, account.accountId ?? "")
                          : false,
                      )
                    }
                  >
                    {CALLS.collect(money(formatUsdc(claimOwed)))}
                  </Button>
                ) : null}
                <Button
                  size="small"
                  emphasis="secondary"
                  disabled={collect.busy}
                  onClick={() => setCollectTo(claimOwed)}
                >
                  {CALLS.collectTo}
                </Button>
              </>
            );
          }

          return (
            <li
              key={p.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-surface3 px-2 py-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_6rem_minmax(0,1fr)]"
            >
              <Link
                href={seriesHref(p.asset, p.cadence)}
                className="-mx-2 flex min-w-0 items-center gap-3 rounded-16 px-2 py-1 hover:bg-surface2 max-md:col-span-2"
              >
                <span className="relative shrink-0">
                  <AssetLogo asset={p.asset} className="size-9" />
                  <span
                    aria-hidden
                    className={cn(
                      "-right-1 -bottom-1 absolute flex size-5 items-center justify-center rounded-full ring-2 ring-surface1 [&_svg]:size-3",
                      up ? "bg-up-secondary text-up" : "bg-down-secondary text-down",
                    )}
                  >
                    {up ? <ArrowUp strokeWidth={3} /> : <ArrowDown strokeWidth={3} />}
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-body-2 text-neutral1 tabular-nums">
                    {up ? MARKETS.up : MARKETS.down} · {money(formatUsdc(BigInt(p.stake)))}
                  </span>
                  <span className="block truncate text-body-3 text-neutral2 tabular-nums">
                    {p.asset} · {MARKETS.cadence[p.cadence]} · {clock.window(p.startMs, p.endMs)}
                  </span>
                </span>
              </Link>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body-3 text-neutral1 tabular-nums">
                  {said.stamp ? <Stamp tone={said.stamp.tone}>{said.stamp.text}</Stamp> : null}
                  <span>{said.line}</span>
                  {p.agent ? <span className="text-neutral2">{CALLS.byAgent(p.agent)}</span> : null}
                </p>
                {said.finished && said.result ? (
                  <p className="text-body-3 text-neutral2 tabular-nums">{said.result}</p>
                ) : null}
              </div>
              <span
                className="text-body-3 text-neutral2 max-md:hidden"
                title={new Date(p.enteredAtMs).toString()}
              >
                {clock.ago(p.enteredAtMs, nowMs)}
              </span>
              {/* Phones: the actions take their own row, so "Where it stands" keeps the row's width. */}
              <div className="flex flex-wrap items-center gap-2 max-md:col-span-2 md:justify-end">
                {action}
                {said.finished && p.round.status !== "open" ? (
                  <>
                    <Button size="small" emphasis="tertiary" onClick={() => setProofOf(p)}>
                      {CALLS.proof}
                    </Button>
                    {state.kind === "won" || state.kind === "lost" ? (
                      <Button size="small" emphasis="tertiary" onClick={() => setSharing(p)}>
                        {CALLS.share}
                      </Button>
                    ) : null}
                  </>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      <CollectTo
        owed={collectTo}
        busy={collect.busy}
        onClose={() => setCollectTo(null)}
        onCollect={(to, label) => collect.claim(to, collectTo ?? BigInt(0), label)}
      />
      <ShareCall net={net} position={sharing} onClose={() => setSharing(null)} />
      <ProofSheet
        net={net}
        asset={proofOf?.asset ?? "ETH"}
        cadence={proofOf?.cadence ?? "5m"}
        round={
          proofOf
            ? {
                startMs: proofOf.startMs,
                endMs: proofOf.endMs,
                open: strikeOf(proofOf.round.open),
                close: strikeOf(proofOf.round.close),
              }
            : null
        }
        onClose={() => setProofOf(null)}
      />
    </>
  );
}

/** Loads the next page when it scrolls into view; says so while it does. */
function MoreSentinel({ loading, onVisible }: { loading: boolean; onVisible: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useRef(onVisible);
  visible.current = onVisible;
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) visible.current();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className="flex min-h-14 items-center gap-2 px-2 text-body-3 text-neutral2"
      aria-live="polite"
    >
      {loading ? (
        <>
          <span
            aria-hidden
            className="size-4 animate-spin rounded-full border-2 border-neutral2 border-r-transparent"
          />
          {CALLS.loadingMore}
        </>
      ) : null}
    </div>
  );
}

function RowsSkeleton({ count }: { count: number }) {
  return (
    <div className="flex flex-col" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders, never reordered
        <div key={i} className="flex items-center gap-3 border-b border-surface3 px-2 py-3">
          <span className="size-9 animate-pulse rounded-full bg-skeleton" />
          <span className="h-10 flex-1 animate-pulse rounded-12 bg-skeleton" />
        </div>
      ))}
    </div>
  );
}
