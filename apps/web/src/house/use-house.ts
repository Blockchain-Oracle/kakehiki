"use client";

import type { CostKind, LedgerCostTx, Network } from "@kakehiki/core";
import type { FinishedRound } from "@kakehiki/db";
import type { TopicDecision } from "@kakehiki/hedera";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ChainEvent, useChainEvents } from "@/live/stream";
import type { HouseAnswer, NavRange } from "@/server/house";
import type { HouseBooks } from "@/server/house-ledger";

/** The NAV line and the House agent's balances and decisions move slowly: read again at most this often. */
const HOUSE_REFETCH_MS = 60_000;
/** Today's books change as rounds settle; the server reads them again at most once a minute. */
const TODAY_REFETCH_MS = 60_000;
/** A burst of chain events (a round settling with its payouts) is one read. */
const CHAIN_THROTTLE_MS = 2_000;
/** The events that move the House's capital and books: a round settled or refunded. */
const FINISHED = new Set(["RoundSettled", "RoundVoided"]);

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as T;
}

/** The House's NAV over `range` and its agent: the server's read for the first range, then from the API. */
export function useHouse(net: Network, range: NavRange, initial: HouseAnswer | null) {
  const seeded = initial !== null && initial.range === range;
  return useQuery({
    queryKey: ["house", net, range],
    queryFn: ({ signal }) => getJson<HouseAnswer>(`/api/house?net=${net}&range=${range}`, signal),
    initialData: seeded ? initial : undefined,
    initialDataUpdatedAt: seeded ? initial.readAtMs : undefined,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: HOUSE_REFETCH_MS,
  });
}

/**
 * The House read for the range on screen or, while that one fails, the last one that answered on this network: a range
 * that won't load costs its chart, not the House agent, the hold's link or the seed's deposit, which every range carries.
 */
export function useHeldHouse(house: { data?: HouseAnswer }, net: Network): HouseAnswer | null {
  const [held, setHeld] = useState<{ net: Network; answer: HouseAnswer } | null>(null);
  useEffect(() => {
    if (house.data) setHeld({ net, answer: house.data });
  }, [house.data, net]);
  return house.data ?? (held?.net === net ? held.answer : null);
}

/** Rounds the House settled with calls on them, 20 a page, newest first. */
export function useSettlements(net: Network) {
  return useInfiniteQuery({
    queryKey: ["house-settlements", net],
    queryFn: ({ pageParam, signal }) =>
      getJson<{ rounds: FinishedRound[]; next: number | null }>(
        `/api/house/settlements?net=${net}${pageParam === null ? "" : `&before=${pageParam}`}`,
        signal,
      ),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.next,
    staleTime: 15_000,
  });
}

/** The House agent's decisions older than the ones the House read shows, 12 a page, read once Show more is pressed. */
export function useOlderDecisions(net: Network, start: number | null, wanted: boolean) {
  return useInfiniteQuery({
    queryKey: ["house-decisions", net, start],
    queryFn: ({ pageParam, signal }) =>
      getJson<{ decisions: TopicDecision[]; next: number | null }>(
        `/api/house/decisions?net=${net}&before=${pageParam}`,
        signal,
      ),
    initialPageParam: start ?? 0,
    getNextPageParam: (last) => last.next,
    enabled: wanted && start !== null,
    staleTime: 30_000,
  });
}

/** One UTC day of the House's books; today's is read again every minute until the day is final. */
export function useBooks(net: Network, day: string) {
  return useQuery({
    queryKey: ["house-books", net, day],
    queryFn: ({ signal }) => getJson<HouseBooks>(`/api/house/ledger?net=${net}&day=${day}`, signal),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    refetchInterval: (query) => (query.state.data?.ledger.final ? false : TODAY_REFETCH_MS),
  });
}

/** One kind of the day's fees, a transaction each: read when its row is opened. */
export function useCostTxs(net: Network, day: string, kind: CostKind, open: boolean) {
  return useQuery({
    queryKey: ["house-books", net, day, kind],
    queryFn: ({ signal }) =>
      getJson<{ txs: LedgerCostTx[] }>(`/api/house/ledger?net=${net}&day=${day}&kind=${kind}`, signal),
    enabled: open,
    staleTime: 30_000,
  });
}

/** When a round settles or is refunded on chain, its settlements, NAV and today's books are read again (once a burst). */
export function useHouseRefresh(net: Network) {
  const queryClient = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const refresh = useCallback(
    (event: ChainEvent) => {
      if (timer.current || !event.events.some((e) => FINISHED.has(e))) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        for (const key of ["house", "house-settlements", "house-books"])
          void queryClient.invalidateQueries({ queryKey: [key, net] });
      }, CHAIN_THROTTLE_MS);
    },
    [queryClient, net],
  );
  useChainEvents(refresh);
}
