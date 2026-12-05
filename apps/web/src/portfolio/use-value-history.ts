"use client";

import type { EntityId, Network } from "@kakehiki/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ValuePoint, ValueRange } from "@/wallet/value";

/**
 * The account's value across a range, from `/api/portfolio/value` (past points only: the page adds "now" from its live
 * total). While another range loads the last one stays on screen. Read again every 15 minutes, as snapshots land.
 */
export function useValueHistory(net: Network, accountId: EntityId | null | undefined, range: ValueRange) {
  return useQuery({
    queryKey: ["value-history", net, accountId, range],
    queryFn: async () => {
      const response = await fetch(
        `/api/portfolio/value?net=${net}&account=${accountId}&range=${encodeURIComponent(range)}`,
      );
      if (!response.ok) throw new Error(`value history: HTTP ${response.status}`);
      return (await response.json()) as { points: ValuePoint[]; bornMs: number | null };
    },
    enabled: Boolean(accountId),
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
    placeholderData: keepPreviousData,
  });
}

/** The range's points with "now" on the end, so the line finishes at the total shown above it. */
export function withNow(points: readonly ValuePoint[], nowUsd: number | null, nowMs: number): ValuePoint[] {
  return nowUsd === null ? [...points] : [...points.filter((p) => p.ms < nowMs), { ms: nowMs, usd: nowUsd }];
}
