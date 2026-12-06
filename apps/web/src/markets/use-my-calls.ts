"use client";

import { type EntityId, entityIdToEvmAddress, type Network } from "@kakehiki/core";
import type { MyPosition, MyRequest } from "@kakehiki/db";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useChainEvents } from "@/live/stream";
import type { ActiveAccount } from "@/wallet/active-account";
import type { AccountSnapshot } from "@/wallet/mirror";

export type { MyPosition, MyRequest };

export interface MyCalls {
  positions: MyPosition[];
  requests: MyRequest[];
  readAtMs: number;
}

/**
 * The addresses RoundBook may know an account by: its EVM alias (what an ECDSA account signs as) and its long-zero
 * form (an Ed25519 account, or a call made before the alias was known). Lowercase, as the indexer stores them.
 */
export function ownersOf(
  account: ActiveAccount | null,
  snapshot: AccountSnapshot | null | undefined,
): string[] {
  const out = new Set<string>();
  const evm = snapshot?.evmAddress ?? account?.evmAddress ?? null;
  if (evm) out.add(evm.toLowerCase());
  const id = snapshot?.accountId ?? account?.accountId ?? null;
  if (id) out.add(entityIdToEvmAddress(id as EntityId).toLowerCase());
  return [...out];
}

export const myCallsKey = (net: Network, owners: readonly string[]) =>
  ["my-calls", net, owners.join(",")] as const;

/**
 * An account's calls, positions and live requests, from the indexer: read again whenever the chain stream says
 * something landed, and every 15 s while any call is still open (a quiet stream after a drop).
 */
export function useMyCalls(net: Network, owners: readonly string[]) {
  const queryClient = useQueryClient();
  const key = myCallsKey(net, owners);
  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<MyCalls> => {
      const response = await fetch(`/api/market/mine?net=${net}&owners=${owners.join(",")}`);
      if (!response.ok) throw new Error(`my calls ${response.status}`);
      return (await response.json()) as MyCalls;
    },
    enabled: owners.length > 0,
    staleTime: 5_000,
    refetchInterval: (q) =>
      q.state.data?.positions.some((p) => p.status === "open") ||
      q.state.data?.requests.some((r) => r.status === "pending")
        ? 15_000
        : false,
  });
  const refresh = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: ["my-calls", net] }),
    [queryClient, net],
  );
  useChainEvents(refresh);
  return query;
}
