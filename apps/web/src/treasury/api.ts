"use client";

/**
 * Treasuries from the browser: the list an account holds seats in, one treasury with its proposals (refetched while
 * any waits, so another owner's signature shows without a reload), and the writes that list what the wallet just did.
 */
import type { EntityId, Network, TreasuryCreate } from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import type { OwnerCheck, ProposalView, TreasuryCard, TreasuryView } from "@/server/treasury";

export type { OwnerCheck, ProposalView, TreasuryCard, TreasuryView };

const WAITING_REFRESH_MS = 8_000;
const IDLE_REFRESH_MS = 30_000;

async function json<T>(response: Response): Promise<T> {
  if (!response.ok && response.status !== 202) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

export function useTreasuries(network: Network, account: string | null) {
  return useQuery({
    queryKey: ["treasuries", network, account],
    // Without an account: the newest treasuries on the network, for a visitor to open.
    queryFn: async () =>
      (
        await json<{ treasuries: TreasuryCard[] }>(
          await fetch(`/api/treasury?net=${network}${account ? `&account=${account}` : ""}`, {
            cache: "no-store",
          }),
        )
      ).treasuries,
    refetchInterval: IDLE_REFRESH_MS,
  });
}

export function useTreasury(network: Network, account: string | null) {
  return useQuery({
    queryKey: ["treasury", network, account],
    enabled: account !== null,
    queryFn: async () => {
      const response = await fetch(`/api/treasury/${account}?net=${network}`, { cache: "no-store" });
      if (response.status === 404) return null;
      return json<TreasuryView>(response);
    },
    refetchInterval: (query) =>
      query.state.data?.proposals.some((p) => p.state === "waiting") ? WAITING_REFRESH_MS : IDLE_REFRESH_MS,
  });
}

export async function checkOwner(network: Network, account: string): Promise<OwnerCheck> {
  return json<OwnerCheck>(await fetch(`/api/treasury/owner?net=${network}&account=${account}`));
}

type Listed<T> = ({ ok: true } & T) | { ok: false; error: string; detail?: string };

/** Posts until the mirror has caught up with what the wallet just did (the server answers 202 while it hasn't). */
async function postListed<T>(url: string, body: unknown): Promise<Listed<T>> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = (await response.json()) as Listed<T>;
    if (response.status !== 202) return result;
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  return { ok: false, error: "not-mirrored" };
}

export function listTreasury(input: TreasuryCreate) {
  return postListed<{ accountId: EntityId }>("/api/treasury", input);
}

export function listProposal(network: Network, treasury: string, txId: string, newOwners: EntityId[] = []) {
  return postListed<{ scheduleId: EntityId }>(`/api/treasury/${treasury}/proposals`, {
    net: network,
    txId,
    newOwners,
  });
}

export async function askCancel(network: Network, treasury: string, scheduleId: string, by: string) {
  const response = await fetch(`/api/treasury/${treasury}/proposals/${scheduleId}/cancel`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ net: network, by }),
  });
  return (await response.json()) as { ok: true } | { ok: false; error: string };
}
