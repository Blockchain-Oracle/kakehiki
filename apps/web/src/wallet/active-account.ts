"use client";

/**
 * The one account the app acts as, whichever way it arrived: a WalletConnect session (HashPack, Kabila, a phone EVM
 * wallet), a browser wallet through wagmi (MetaMask and other EIP-6963 wallets), or this browser's test account.
 * Several can be connected at once (a test account and a wallet); the last one chosen is active, and the account
 * panel switches between them. Everything that shows or signs for "you" reads this.
 */
import { type EntityId, evmAddressToEntityId, HBAR_DECIMALS, type Network } from "@kakehiki/core";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import type { Hex } from "viem";
import { type Connector, useConnection, useConnections as useWagmiConnections } from "wagmi";
import { USDC_DECIMALS } from "@/format";
import { useHydrated } from "@/kit/use-hydrated";
import { useDeviceSettings } from "@/settings/store";
import { readSpendingLimit } from "./account-actions";
import { type AccountSnapshot, readAccount, readHbarUsd } from "./mirror";
import { testAccountStore } from "./test-account";
import { holdingsUsd } from "./value";
import { useWalletConnectSession } from "./WalletProvider";
import { WALLETCONNECT_CONNECTOR_ID } from "./walletconnect-connector";
import { identityFromPeer, METAMASK, TEST_WALLET, type WalletIdentity } from "./wallets";

export type AccountSource = "test" | "walletconnect" | "injected";

const ACTIVE_KEY = "kakehiki.wallet.active";
const RECENT_KEY = "kakehiki.wallet.recent";

const CHAIN_NETWORK: Record<number, Network> = { 296: "testnet", 295: "mainnet" };

export interface ActiveAccount {
  /** Unique among the connected ones: `test`, `walletconnect`, or `injected:<connector id>`. */
  key: string;
  source: AccountSource;
  wallet: WalletIdentity;
  /** Null for an EVM address with no Hedera account yet (MetaMask before its first transaction). */
  accountId: EntityId | null;
  evmAddress: Hex | null;
  /** The network the wallet reports; `other` for a chain that isn't Hedera; the test account follows the app. */
  walletNetwork: Network | "other";
  /** The wagmi connector that signs EVM calls for it (MetaMask's, or the one over the WalletConnect session). */
  connector?: Connector;
}

// The chosen source and the last wallet used, kept in this browser.
const prefListeners = new Set<() => void>();
function readPref(): string {
  return typeof window === "undefined" ? "" : (localStorage.getItem(ACTIVE_KEY) ?? "");
}
export function setActiveSource(key: string | null): void {
  if (key) localStorage.setItem(ACTIVE_KEY, key);
  else localStorage.removeItem(ACTIVE_KEY);
  for (const listener of prefListeners) listener();
}
export function rememberWallet(walletId: string): void {
  localStorage.setItem(RECENT_KEY, walletId);
}
export function recentWallet(): string | null {
  return typeof window === "undefined" ? null : localStorage.getItem(RECENT_KEY);
}
function useActivePref(): string {
  return useSyncExternalStore(
    (listener) => {
      prefListeners.add(listener);
      return () => prefListeners.delete(listener);
    },
    readPref,
    () => "",
  );
}

/** `hedera:testnet:0.0.123` → network and id. */
function parseHedera(caip: string): { network: Network; accountId: EntityId } | null {
  const [, net, id] = caip.split(":");
  if ((net !== "testnet" && net !== "mainnet") || !id) return null;
  return { network: net, accountId: id as EntityId };
}

/** `eip155:296:0xabc…` → chain and address. */
function parseEvm(caip: string): { chainId: number; address: Hex } | null {
  const [, chain, address] = caip.split(":");
  if (!chain || !address) return null;
  return { chainId: Number(chain), address: address.toLowerCase() as Hex };
}

export interface Connections {
  /** A wallet is being restored after a reload: the button reads "Reconnecting your wallet…". */
  restoring: boolean;
  active: ActiveAccount | null;
  /** Every connected account, active first, for Switch wallet. */
  all: ActiveAccount[];
}

/** What the server renders: every wallet store starts empty there. */
const SERVER_VIEW: Connections = { restoring: false, active: null, all: [] };

/**
 * Every connected account and the active one. An EVM alias address (MetaMask on an ECDSA account) gets its `0.0.x` from
 * the mirror node, through the same cached read as its balances, so the button, Switch wallet and every action name
 * the account by its Hedera ID; one with no account yet stays null.
 *
 * While a component hydrates it gets what the server saw (no wallet, not restoring): the wallet can reconnect before a
 * streamed section of the page hydrates, and a section drawn from the browser's account there would not match the
 * server's HTML. One render later it gets the real accounts.
 */
export function useConnections(): Connections {
  const hydrated = useHydrated();
  const { network } = useDeviceSettings();
  const pref = useActivePref();
  const session = useWalletConnectSession();
  const test = useSyncExternalStore(
    testAccountStore.subscribe,
    testAccountStore.getSnapshot,
    testAccountStore.getServerSnapshot,
  );
  const evm = useConnection();
  const evmConnections = useWagmiConnections();
  const sessionConnector = evmConnections.find(
    (c) => c.connector.id === WALLETCONNECT_CONNECTOR_ID,
  )?.connector;

  const all: ActiveAccount[] = [];
  if (session.status === "connected") {
    const hedera = session.hederaAccounts.map(parseHedera).filter((a) => a !== null);
    const chosen = hedera.find((a) => a.network === network) ?? hedera[0];
    const evmAccounts = session.evmAccounts.map(parseEvm).filter((a) => a !== null);
    const evmChosen = evmAccounts.find((a) => CHAIN_NETWORK[a.chainId] === network) ?? evmAccounts[0];
    all.push({
      key: "walletconnect",
      source: "walletconnect",
      wallet: identityFromPeer(session.peer),
      accountId: chosen?.accountId ?? (evmChosen ? evmAddressToEntityId(evmChosen.address) : null),
      evmAddress: evmChosen?.address ?? null,
      walletNetwork: chosen?.network ?? (evmChosen ? (CHAIN_NETWORK[evmChosen.chainId] ?? "other") : "other"),
      connector: sessionConnector,
    });
  }
  for (const connection of evmConnections) {
    if (connection.connector.id === WALLETCONNECT_CONNECTOR_ID) continue;
    const address = connection.accounts[0].toLowerCase() as Hex;
    const { connector } = connection;
    all.push({
      key: `injected:${connector.id}`,
      source: "injected",
      wallet: { id: connector.id, name: connector.name, logo: connector.icon ?? METAMASK.logo },
      // A long-zero address is an account id in disguise; an alias address is resolved by the mirror node.
      accountId: evmAddressToEntityId(address),
      evmAddress: address,
      walletNetwork: CHAIN_NETWORK[connection.chainId] ?? "other",
      connector,
    });
  }
  if (test.status === "ready" && !test.signedOut && test.accountId && network === "testnet") {
    all.push({
      key: "test",
      source: "test",
      wallet: TEST_WALLET,
      accountId: test.accountId,
      evmAddress: test.evmAddress,
      walletNetwork: "testnet",
    });
  }
  const unresolved = all.filter((a) => !a.accountId && a.evmAddress).map((a) => a.evmAddress as Hex);
  const lookups = useQueries({
    queries: unresolved.map((address) => ({
      queryKey: ["account", network, address],
      queryFn: () => readAccount(network, address),
      staleTime: 10_000,
    })),
  });
  for (const account of all) {
    if (account.accountId || !account.evmAddress) continue;
    account.accountId = lookups[unresolved.indexOf(account.evmAddress)]?.data?.accountId ?? null;
  }
  if (!hydrated) return SERVER_VIEW;
  const active = all.find((a) => a.key === pref) ?? all[0] ?? null;
  return {
    restoring: session.status === "restoring" || evm.status === "reconnecting" || test.status === "checking",
    active,
    all: active ? [active, ...all.filter((a) => a !== active)] : all,
  };
}

/**
 * The active account as the mirror node knows it on the app's network: its `0.0.x` (resolved from an EVM address),
 * key type, HBAR and USDC. Refetched every 15 s while something shows it.
 */
export function useAccountSnapshot(account: ActiveAccount | null) {
  const { network } = useDeviceSettings();
  // Keyed by the EVM address when there is one: it doesn't change when the `0.0.x` arrives, so no second read.
  const id = account?.evmAddress ?? account?.accountId ?? null;
  return useQuery({
    queryKey: ["account", network, id],
    queryFn: () => readAccount(network, id as string),
    enabled: id !== null,
    staleTime: 10_000,
    refetchInterval: 15_000,
  });
}

/** HBAR in dollars, from the network's own exchange rate; refreshed every 10 minutes. */
export function useHbarUsd() {
  const { network } = useDeviceSettings();
  return useQuery({
    queryKey: ["hbar-usd", network],
    queryFn: () => readHbarUsd(network),
    staleTime: 600_000,
    refetchInterval: 600_000,
  });
}

/** What the Kakehiki vault may take from this account (USDC base units), read from the mirror node. */
export function useSpendingLimit(accountId: EntityId | null | undefined) {
  const { network } = useDeviceSettings();
  return useQuery({
    queryKey: ["allowance", network, accountId],
    queryFn: () => readSpendingLimit(network, accountId as EntityId),
    enabled: Boolean(accountId),
    staleTime: 10_000,
  });
}

// The account that just connected, so its page asks "Is this you?" until the panel closes.
let fresh: string | null = null;
const freshListeners = new Set<() => void>();
export function markFresh(key: string | null): void {
  fresh = key;
  for (const listener of freshListeners) listener();
}
export function useFreshKey(): string | null {
  return useSyncExternalStore(
    (listener) => {
      freshListeners.add(listener);
      return () => freshListeners.delete(listener);
    },
    () => fresh,
    () => null,
  );
}

/**
 * What an account holds and is worth in dollars (HBAR at the network's own rate; WHBAR is HBAR wrapped one for one, so
 * it is valued the same), in whole units. `total` waits for both the balances and the rate.
 */
export function accountValue(snapshot: AccountSnapshot | null | undefined, hbarUsd: number | undefined) {
  const hbar = snapshot ? Number(snapshot.tinybars) / 10 ** HBAR_DECIMALS : null;
  const usdc = snapshot?.usdc != null ? Number(snapshot.usdc) / 10 ** USDC_DECIMALS : 0;
  const whbar = snapshot?.whbar ? Number(snapshot.whbar) / 10 ** HBAR_DECIMALS : 0;
  // The total adds the values as each row shows them (cut to the cent), so the parts always add up to it.
  const total = hbar !== null && hbarUsd !== undefined ? holdingsUsd({ hbar, usdc, whbar }, hbarUsd) : null;
  return { hbar, usdc, whbar, total };
}
