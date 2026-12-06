"use client";

import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { pictureUrl, useMyAgents } from "@/agents/api";
import { ACTIVITY, PORTFOLIO } from "@/copy/web";
import { ActivityItem, ActivitySkeleton } from "@/flow/activity-row";
import { useActivityPages } from "@/flow/use-money-action";
import { cn } from "@/kit/cn";
import { useHydrated } from "@/kit/use-hydrated";
import { useDeviceSettings } from "@/settings/store";
import { type ActiveAccount, useAccountSnapshot, useConnections } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";
import { ConnectBanner } from "./connect-banner";

type Filter = keyof typeof ACTIVITY.filters;
const FILTERS: readonly Filter[] = [
  "all",
  "call",
  "sell-back",
  "collect",
  "send",
  "allow-usdc",
  "spending-limit",
  "keep-my-work",
];
/** A filter's actions: Calls include filling your own request; Collects include a voided round's stake back. */
const FILTER_ACTIONS: Partial<Record<Filter, readonly string[]>> = {
  call: ["call", "fill"],
  collect: ["collect", "stake-back"],
};
const ROW_ESTIMATE = 72;

/**
 * Every action on the account, newest first, as one long list that only draws what's on screen and loads the next
 * page as you near the end; filtered by kind and, for a signed-in owner, by agent (`?agent=` opens it filtered); open
 * rows spin until the worker or the page settles them.
 */
export function ActivityList() {
  const hydrated = useHydrated();
  const { active, restoring } = useConnections();
  if (!hydrated) return <ActivitySkeleton count={8} />;
  if (!active)
    return restoring ? (
      <p className="text-body-2 text-neutral2">{PORTFOLIO.reconnecting}</p>
    ) : (
      <ConnectBanner />
    );
  return <Rows account={active} />;
}

function Rows({ account }: { account: ActiveAccount }) {
  "use no memo"; // The virtualizer keeps its own state between renders; the compiler mustn't cache what it returns.
  const { network } = useDeviceSettings();
  // An EVM address's `0.0.x` may still be on its way from the mirror node: rows wait for it, never "Nothing yet".
  const snapshot = useAccountSnapshot(account);
  const accountId = account.accountId ?? snapshot.data?.accountId ?? null;
  const resolving = accountId === null && snapshot.data === undefined;
  const [filter, setFilter] = useState<Filter>("all");
  // Mounted after hydration, so the address bar can be read here: an agent's home links to its own Activity.
  const [agent, setAgent] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("agent"),
  );
  const owner = useOwner(account, network);
  const mine = useMyAgents(network, owner.signedIn);
  const agents = (mine.data?.agents ?? []).filter((row) => row.agent.state !== "draft");
  const pages = useActivityPages(
    network,
    accountId,
    filter === "all" ? [] : (FILTER_ACTIONS[filter] ?? [filter]),
    agent,
  );
  const rows = pages.data?.pages.flatMap((page) => page.activity) ?? [];
  const pending = pages.data?.pages[0]?.pending ?? 0;

  const listRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  useLayoutEffect(() => {
    const top = listRef.current?.getBoundingClientRect().top;
    if (top !== undefined) setOffset(top + window.scrollY);
  }, []);
  const virtualizer = useWindowVirtualizer({
    count: rows.length + (pages.hasNextPage ? 1 : 0),
    estimateSize: () => ROW_ESTIMATE,
    overscan: 8,
    scrollMargin: offset,
  });
  const items = virtualizer.getVirtualItems();
  const last = items.at(-1)?.index ?? -1;

  // Near the end of what's loaded: the next page.
  useEffect(() => {
    if (last >= rows.length - 1 && pages.hasNextPage && !pages.isFetchingNextPage) void pages.fetchNextPage();
  }, [last, rows.length, pages]);

  return (
    <div>
      <div
        role="toolbar"
        aria-label={ACTIVITY.title}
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
            {ACTIVITY.filters[option]}
          </button>
        ))}
        {pending > 0 ? (
          <span className="ml-auto flex shrink-0 items-center gap-1.5 text-body-3 text-accent1-ink">
            <span
              aria-hidden
              className="size-3.5 animate-spin rounded-full border-2 border-accent1 border-r-transparent"
            />
            {ACTIVITY.pending(pending)}
          </span>
        ) : null}
      </div>

      {agents.length > 0 ? (
        <div
          role="toolbar"
          aria-label={ACTIVITY.byAgent}
          className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0"
        >
          <span className="shrink-0 text-body-3 text-neutral2">{ACTIVITY.byAgent}</span>
          {[null, ...agents.map((row) => row.agent)].map((option) => (
            <button
              key={option?.id ?? "all"}
              type="button"
              aria-pressed={agent === (option?.id ?? null)}
              onClick={() => setAgent(option?.id ?? null)}
              className={cn(
                "flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-button-3 transition-colors",
                option ? "pl-1.5" : "",
                agent === (option?.id ?? null)
                  ? "border-neutral1 bg-surface2 text-neutral1"
                  : "border-surface3 text-neutral2 hover:bg-surface2 hover:text-neutral1",
              )}
            >
              {option ? (
                // biome-ignore lint/performance/noImgElement: the agent's picture, served from its own route
                <img src={pictureUrl(option)} alt="" className="size-6 rounded-full bg-surface2" />
              ) : null}
              {option?.name ?? ACTIVITY.everyAgent}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex gap-3 border-b border-surface3 px-2 pb-2 text-body-4 text-neutral2 max-md:hidden">
        <span className="w-10" />
        <span className="flex-1">{ACTIVITY.columns.what}</span>
        <span className="w-36">{ACTIVITY.columns.by}</span>
        <span className="text-right">
          {ACTIVITY.columns.amount} · {ACTIVITY.columns.time}
        </span>
        <span className="w-4" />
      </div>

      {pages.isError ? (
        <button
          type="button"
          onClick={() => void pages.refetch()}
          className="min-h-12 text-body-2 text-critical underline-offset-2 hover:underline"
        >
          {ACTIVITY.loadFailed} · {ACTIVITY.retry}
        </button>
      ) : snapshot.data === null ? (
        <p className="py-12 text-center text-body-2 text-neutral2">{PORTFOLIO.noAccount}</p>
      ) : resolving || pages.isPending ? (
        <ActivitySkeleton count={8} />
      ) : rows.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-subheading-1 text-neutral1">
            {filter === "all" && !agent ? ACTIVITY.empty : ACTIVITY.emptyFiltered}
          </p>
          <p className="pt-1 text-body-3 text-neutral2">{ACTIVITY.emptyBody}</p>
        </div>
      ) : null}

      <div
        ref={listRef}
        className="relative"
        style={{ height: rows.length ? virtualizer.getTotalSize() : 0 }}
      >
        {items.map((item) => {
          const row = rows[item.index];
          return (
            <div
              key={item.key}
              data-index={item.index}
              ref={virtualizer.measureElement}
              className="absolute top-0 left-0 w-full px-2"
              style={{ transform: `translateY(${item.start - virtualizer.options.scrollMargin}px)` }}
            >
              {row ? (
                <ActivityItem row={row} network={network} wide />
              ) : (
                <p className="flex min-h-16 items-center gap-2 text-body-3 text-neutral2" aria-live="polite">
                  <span
                    aria-hidden
                    className="size-4 animate-spin rounded-full border-2 border-neutral2 border-r-transparent"
                  />
                  {ACTIVITY.loadingMore}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
