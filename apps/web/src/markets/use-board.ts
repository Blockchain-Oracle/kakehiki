"use client";

import type { Network } from "@kakehiki/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { liveStream, useChainEvents } from "@/live/stream";
import type { Board } from "@/server/market";

/** Every 5-minute boundary is also a 15-minute one: one timer covers both cadences. */
const BOUNDARY_MS = 5 * 60_000;
/** Read again this long after a boundary: the new round's rows and books are written by then. */
const AFTER_BOUNDARY_MS = 2_000;
/** A burst of chain events (a fill, its settlement, a payment) is one read. */
const CHAIN_THROTTLE_MS = 1_000;
/** A safety net when nothing else asks: the status row and latest calls stay at most this old. */
const REFETCH_MS = 60_000;

export const boardKey = (net: Network) => ["board", net] as const;

async function fetchBoard(net: Network, signal: AbortSignal): Promise<Board> {
  const response = await fetch(`/api/market?net=${net}`, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`The board answered ${response.status}`);
  return (await response.json()) as Board;
}

/**
 * The board for `net`: the server's read on first paint, then read again when a round turns over, when the chain
 * says something happened (an entry, a recorded price, a settlement) and after the stream missed a stretch. Its
 * seconds seed the tab's stream, so charts draw at once.
 */
export function useBoard(net: Network, initial: Board | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: boardKey(net),
    queryFn: ({ signal }) => fetchBoard(net, signal),
    initialData: initial?.net === net ? initial : undefined,
    initialDataUpdatedAt: initial?.net === net ? initial.nowMs : undefined,
    staleTime: 10_000,
    refetchInterval: REFETCH_MS,
  });
  const board = query.data ?? null;

  useEffect(() => {
    if (board) liveStream().seed(board.net, board.points);
  }, [board]);

  // A round turns over: read the new one's rows, then wait for the next boundary.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      const now = Date.now();
      const at = Math.floor(now / BOUNDARY_MS) * BOUNDARY_MS + BOUNDARY_MS + AFTER_BOUNDARY_MS;
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: boardKey(net) });
        arm();
      }, at - now);
    };
    arm();
    return () => clearTimeout(timer);
  }, [queryClient, net]);

  // The chain moved, or the stream missed a stretch: read again, at most once a second.
  const last = useRef(0);
  const trailing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = useCallback(() => {
    const invalidate = () => {
      last.current = Date.now();
      void queryClient.invalidateQueries({ queryKey: boardKey(net) });
    };
    const wait = last.current + CHAIN_THROTTLE_MS - Date.now();
    if (wait <= 0) return invalidate();
    if (trailing.current) return;
    trailing.current = setTimeout(() => {
      trailing.current = null;
      invalidate();
    }, wait);
  }, [queryClient, net]);
  useChainEvents(refresh);
  useEffect(() => liveStream().onResync(refresh), [refresh]);
  useEffect(
    () => () => {
      if (trailing.current) clearTimeout(trailing.current);
    },
    [],
  );

  return { board, error: query.isError && !board, refetch: () => void query.refetch() };
}
