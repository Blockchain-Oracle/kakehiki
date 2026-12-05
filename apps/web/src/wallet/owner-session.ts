"use client";

/**
 * Signing in as an owner: the account signs a short challenge once (it sends nothing and costs nothing), the server
 * checks it against the key the mirror node shows, and an HttpOnly cookie remembers it for a week. Owner-only actions
 * (making, pausing, teaching or deleting an agent, answering its asks) need it; reading never does.
 *
 * - the test account signs with its key in this browser (an EVM personal-message signature);
 * - HashPack and Kabila sign with `hedera_signMessage` (HIP-820), Ed25519 or ECDSA alike;
 * - MetaMask and EVM phone wallets sign a personal message through wagmi.
 */
import type { EntityId, Network } from "@kakehiki/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import type { Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { signMessage } from "wagmi/actions";
import type { ActiveAccount } from "./active-account";
import { testPrivateKey } from "./test-account";
import { wagmiConfig } from "./wagmi-config";
import { connectedProvider, walletConnectStore } from "./walletconnect-session";

export interface OwnerSession {
  net: Network;
  accountId: EntityId;
  evmAddress: Hex | null;
}

const KEY = ["owner-session"] as const;

export function useOwnerSessions() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const response = await fetch("/api/session", { cache: "no-store" });
      if (!response.ok) throw new Error(`session: HTTP ${response.status}`);
      return ((await response.json()) as { owners: OwnerSession[] }).owners;
    },
    staleTime: 60_000,
  });
}

async function signChallenge(
  account: ActiveAccount,
  network: Network,
  message: string,
): Promise<{ method: "evm" | "hedera"; signature: string }> {
  if (account.source === "test") {
    const key = await testPrivateKey();
    if (!key) throw new Error("This browser no longer has the test account's key");
    return { method: "evm", signature: await privateKeyToAccount(key.raw as Hex).signMessage({ message }) };
  }
  const hedera = walletConnectStore
    .getSnapshot()
    .hederaAccounts.some((a) => a === `hedera:${network}:${account.accountId}`);
  if (account.source === "walletconnect" && hedera) {
    const provider = await connectedProvider();
    if (!provider) throw new Error("The wallet isn't connected");
    const signed = await provider.hedera_signMessage({
      signerAccountId: `hedera:${network}:${account.accountId}`,
      message,
    });
    return { method: "hedera", signature: signed.signatureMap };
  }
  if (!account.connector || !account.evmAddress) throw new Error("This wallet can't sign a message here");
  const signature = await signMessage(wagmiConfig(), {
    message,
    account: account.evmAddress,
    connector: account.connector,
  } as never);
  return { method: "evm", signature };
}

/** Signs in as `account` on `network`; resolves with the owner the server now remembers. */
export async function signInAs(account: ActiveAccount, network: Network): Promise<OwnerSession> {
  if (!account.accountId) throw new Error("This wallet has no Hedera account yet");
  const challenge = await fetch("/api/session/challenge", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ net: network, accountId: account.accountId }),
  });
  if (!challenge.ok) throw new Error("Couldn't start signing in");
  const { message, ticket } = (await challenge.json()) as { message: string; ticket: string };
  const signed = await signChallenge(account, network, message);
  const response = await fetch("/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, ticket, ...signed }),
  });
  const body = (await response.json().catch(() => ({}))) as { owner?: OwnerSession; error?: string };
  if (!response.ok || !body.owner) throw new Error(body.error ?? "Couldn't sign in");
  return body.owner;
}

/**
 * Whether `account` is signed in on `network`, and a `signIn` that asks the wallet once and refreshes every page's
 * view of it. `error` is the last attempt's reason, in words.
 */
export function useOwner(account: ActiveAccount | null, network: Network) {
  const sessions = useOwnerSessions();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedIn =
    !!account?.accountId &&
    (sessions.data ?? []).some((s) => s.net === network && s.accountId === account.accountId);
  const signIn = useCallback(async () => {
    if (!account) return false;
    setPending(true);
    setError(null);
    try {
      await signInAs(account, network);
      await queryClient.invalidateQueries({ queryKey: KEY });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setPending(false);
    }
  }, [account, network, queryClient]);
  return { signedIn, checking: sessions.isPending, signIn, pending, error };
}
