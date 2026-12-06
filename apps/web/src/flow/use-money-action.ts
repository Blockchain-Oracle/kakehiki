"use client";

import {
  type EntityId,
  entityIdToEvmAddress,
  MONEY_ACTIONS,
  type MoneyAction,
  type Network,
} from "@kakehiki/core";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { FLOW, failureCopy } from "@/copy/web";
import { type ChainEvent, useChainEvents } from "@/live/stream";
import { notify } from "@/shell/alerts";
import { useConnections } from "@/wallet/active-account";
import { hashscanTx } from "@/wallet/sign";
import { type ActivityView, listActivity, OPEN_VIEW_STATES } from "./activity-api";
import { onActivity } from "./broadcast";
import { type ActionSpec, type FlowPhase, runAction } from "./run";

const BUSY: readonly FlowPhase["phase"][] = ["preparing", "wallet", "accepted"];
const PAGE_SIZE = 30;

/** What a page says when its action ends: the toast's title when it's done, and when it didn't go through. */
export interface ActionCopy {
  done: string;
  /** A second line on the done toast, when something about the result needs saying. */
  doneBody?: string;
  /**
   * The page says the result itself once it has read it (a call's payout, a live request's fill): no done toast here.
   * Failures and "checking" still toast.
   */
  quietDone?: boolean;
  failed: string;
  /** The thing's own logo on the toast (an asset's, an agent's face); the bell otherwise. */
  icon?: ReactNode;
}

/**
 * One money action on a page, through the shared flow: its phase to draw, `run` to start it, `reset` to go back to
 * the form. The end reaches the person as a toast with its HashScan link (a declined signature and a waiting lock are
 * said in place, not toasted), and the account's balances and Activity refresh in every tab. Given the action, a page
 * opened while another tab's (or an earlier visit's) action on the same object is still unsettled reads "Checking
 * your last …" before anyone clicks; the server refuses a second one either way.
 */
export function useMoneyAction(lockOn?: { network: Network; accountId: string | null; action: MoneyAction }) {
  const queryClient = useQueryClient();
  const [own, setPhase] = useState<FlowPhase | null>(null);
  const activity = useActivity(lockOn?.network ?? "testnet", lockOn ? lockOn.accountId : null);
  const open = lockOn ? openOn(activity.data?.activity, lockOn.action) : null;
  const phase: FlowPhase | null = own ?? (open ? { phase: "checking-last", activity: open } : null);

  const run = useCallback(
    async (spec: ActionSpec, copy: ActionCopy): Promise<FlowPhase> => {
      let end: FlowPhase;
      try {
        end = await runAction(spec, setPhase);
      } catch (error) {
        // Nothing reached a wallet: preparing it failed, or Kakehiki's server couldn't write it down.
        end = {
          phase: "failed",
          code: "LOCAL",
          charged: false,
          txId: null,
          message: error instanceof Error ? error.message : String(error),
        };
      }
      setPhase(end);
      void queryClient.invalidateQueries({ queryKey: ["account", spec.network] });
      void queryClient.invalidateQueries({ queryKey: ["allowance", spec.network] });
      const link = (txId: string | null) =>
        txId ? { label: FLOW.onHashScan, url: hashscanTx(spec.network, txId) } : undefined;
      if (end.phase === "done" && !copy.quietDone) {
        notify({ title: copy.done, body: copy.doneBody, external: link(end.txId), icon: copy.icon });
      }
      if (end.phase === "unknown")
        notify({ title: FLOW.unknown, body: FLOW.unknownBody, external: link(end.txId), icon: copy.icon });
      if (end.phase === "failed") {
        notify({
          icon: copy.icon,
          title: copy.failed,
          body: `${end.message ?? failureCopy(end.code)} · ${end.charged ? FLOW.feeCharged : FLOW.nothingCharged}`,
          external: link(end.txId),
        });
      }
      return end;
    },
    [queryClient],
  );

  return {
    phase,
    busy: phase !== null && BUSY.includes(phase.phase),
    run,
    reset: useCallback(() => setPhase(null), []),
  };
}

/** Seconds since `since`, ticking while shown (the "Sent · waiting for Hedera · 4 s" line). */
export function useElapsed(since: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [since]);
  return since === null ? 0 : Math.max(0, Math.round((now - since) / 1000));
}

/** Refreshes an account's Activity and balances whenever any tab's flow changes them. */
/** A chain notice names at most this many accounts; a fuller one may have touched anyone's. */
const NOTICE_MAX_ACCOUNTS = 40;

function useActivityEvents(network: Network, accountId: string | null) {
  const queryClient = useQueryClient();
  const { all } = useConnections();
  const alias = all.find((c) => c.accountId === accountId)?.evmAddress?.toLowerCase() ?? null;
  useEffect(
    () =>
      onActivity((message) => {
        if (message.network !== network || message.account !== accountId) return;
        void queryClient.invalidateQueries({ queryKey: ["activity", network, accountId] });
        void queryClient.invalidateQueries({ queryKey: ["account", network] });
      }),
    [network, accountId, queryClient],
  );
  // What reached the account on chain (a payout, a fill, a call made elsewhere) shows without a reload.
  const onChain = useCallback(
    (event: ChainEvent) => {
      if (!accountId) return;
      const longZero = entityIdToEvmAddress(accountId as EntityId).toLowerCase();
      const touched =
        event.accounts.length >= NOTICE_MAX_ACCOUNTS ||
        event.accounts.some((a) => {
          const address = a.toLowerCase();
          return address === longZero || address === alias;
        });
      if (touched) void queryClient.invalidateQueries({ queryKey: ["activity", network, accountId] });
    },
    [network, accountId, alias, queryClient],
  );
  useChainEvents(onChain);
}

/**
 * An account's latest Activity and how many actions are still open, refreshed whenever any tab's flow changes it,
 * and every few seconds while one is open (the worker settles what a closed page left).
 */
export function useActivity(network: Network, accountId: string | null, limit = 10) {
  useActivityEvents(network, accountId);
  return useQuery({
    queryKey: ["activity", network, accountId, "latest", limit],
    queryFn: () => listActivity(network, accountId as string, { limit }),
    enabled: accountId !== null,
    refetchInterval: (query) => ((query.state.data?.pending ?? 0) > 0 ? 4_000 : false),
  });
}

/** Every page of an account's Activity, optionally only some kinds of action, for the Activity page's long list. */
export function useActivityPages(
  network: Network,
  accountId: string | null,
  actions: readonly string[],
  agent: string | null = null,
) {
  useActivityEvents(network, accountId);
  return useInfiniteQuery({
    queryKey: ["activity", network, accountId, "pages", actions.join(","), agent ?? "all"],
    queryFn: ({ pageParam }) =>
      listActivity(network, accountId as string, { limit: PAGE_SIZE, before: pageParam, actions, agent }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next,
    enabled: accountId !== null,
    refetchInterval: (query) => ((query.state.data?.pages[0]?.pending ?? 0) > 0 ? 4_000 : false),
  });
}

/** The action still open on the same object as `action` (its lock), if any. */
export function openOn(rows: readonly ActivityView[] | undefined, action: keyof typeof MONEY_ACTIONS) {
  const object = MONEY_ACTIONS[action];
  return (
    rows?.find(
      (row) =>
        OPEN_VIEW_STATES.includes(row.state) &&
        row.action in MONEY_ACTIONS &&
        MONEY_ACTIONS[row.action as keyof typeof MONEY_ACTIONS] === object,
    ) ?? null
  );
}
