"use client";

/**
 * The borrow place from the browser: the market, and with an owner their position, guard and history. Refetched every
 * 15 s while shown (health moves with every oracle update and interest adds every second), and after any money action.
 */
import type { Network } from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import type { Hex } from "viem";
import type { BorrowView } from "@/server/borrow";

export type { BorrowView };

export const BORROW_REFRESH_MS = 15_000;

export async function readBorrowView(network: Network, owner: Hex | null): Promise<BorrowView> {
  const query = new URLSearchParams({ net: network });
  if (owner) query.set("owner", owner);
  const response = await fetch(`/api/borrow?${query}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Borrow read failed: HTTP ${response.status}`);
  return (await response.json()) as BorrowView;
}

export function useBorrow(network: Network, owner: Hex | null) {
  return useQuery({
    queryKey: ["borrow", network, owner],
    queryFn: () => readBorrowView(network, owner),
    staleTime: 5_000,
    refetchInterval: BORROW_REFRESH_MS,
  });
}
