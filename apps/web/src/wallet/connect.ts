"use client";

/**
 * The wallets the Connect page lists, and connecting or disconnecting one. HashPack and Kabila pair over WalletConnect
 * (QR on a computer, their app by deep link on a phone), listed once even when their extension also announces an EVM
 * provider. MetaMask and other browser wallets connect through wagmi; on a phone without one, MetaMask and any other
 * wallet pair over WalletConnect too. Whatever connects becomes the active account.
 */
import { NETWORK_NAMES, type Network } from "@kakehiki/core";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { type Connector, useConnectors } from "wagmi";
import { connect, disconnect } from "wagmi/actions";
import { CONNECT } from "@/copy/web";
import {
  type ActiveAccount,
  markFresh,
  recentWallet,
  rememberWallet,
  setActiveSource,
} from "./active-account";
import { NATIVE_WALLETS, type NativeWallet, pairingDeepLink } from "./constants";
import { resumeTestAccount, signOutTestAccount } from "./test-account";
import { wagmiConfig } from "./wagmi-config";
import { WALLETCONNECT_CONNECTOR_ID } from "./walletconnect-connector";
import {
  cancelPairing,
  connectWalletConnect,
  disconnectWalletConnect,
  walletConnectStore,
} from "./walletconnect-session";
import { METAMASK, NATIVE_RDNS, nativeIdentity, WALLETCONNECT, type WalletIdentity } from "./wallets";

const METAMASK_RDNS = "io.metamask";
const METAMASK_DOWNLOAD = "https://metamask.io/download";
const CHAIN_ID = { testnet: 296, mainnet: 295 } as const satisfies Record<Network, number>;

export type WalletOption =
  | { kind: "native"; key: string; identity: WalletIdentity; wallet: NativeWallet; recent: boolean }
  | { kind: "injected"; key: string; identity: WalletIdentity; connector: Connector; recent: boolean }
  | { kind: "install"; key: string; identity: WalletIdentity; href: string; recent: boolean }
  | { kind: "pair"; key: string; identity: WalletIdentity; target: PairingTarget; recent: boolean };

/** Who the QR or deep link is for: names the pairing page ("Open HashPack and scan") and opens the app on a phone. */
export interface PairingTarget {
  identity: WalletIdentity;
  /** The wallet app's link carrying the pairing URI; phones open it as soon as the URI arrives. */
  deepLink: (uri: string) => string;
  native?: NativeWallet;
}

export function nativeTarget(wallet: NativeWallet): PairingTarget {
  return {
    identity: nativeIdentity(wallet),
    deepLink: (uri) => pairingDeepLink(wallet, uri),
    native: wallet,
  };
}

const METAMASK_TARGET: PairingTarget = {
  identity: METAMASK,
  deepLink: (uri) => `metamask://wc?uri=${encodeURIComponent(uri)}`,
};
/** Any other phone wallet: the bare `wc:` link, which the phone hands to whichever wallet app takes it. */
const ANY_TARGET: PairingTarget = { identity: WALLETCONNECT, deepLink: (uri) => uri };

/**
 * A connector's EIP-6963 ids. wagmi makes each announced wallet's connector with `id` set to its `rdns` and leaves
 * `rdns` itself empty; a connector built with `injected({ target })` may set `rdns`. Both are read.
 */
function rdnsOf(connector: Connector): string[] {
  return [connector.rdns ?? [], connector.id].flat();
}

/** The list, in the panel's order: HashPack, Kabila, MetaMask, other detected wallets, then any phone wallet. */
export function useWalletOptions(phone: boolean): WalletOption[] {
  const connectors = useConnectors();
  const recent = typeof window === "undefined" ? null : recentWallet();
  const browser = connectors.filter(
    (c) => c.id !== WALLETCONNECT_CONNECTOR_ID && !rdnsOf(c).some((r) => NATIVE_RDNS.has(r)),
  );
  // The generic connector is window.ethereum; drop it once a wallet has announced itself properly (EIP-6963).
  const announced = browser.filter((c) => c.id !== "injected");
  const injected = announced.length
    ? announced
    : typeof window !== "undefined" && window.ethereum
      ? browser
      : [];

  const options: WalletOption[] = NATIVE_WALLETS.map((wallet) => ({
    kind: "native" as const,
    key: wallet.id,
    identity: nativeIdentity(wallet),
    wallet,
    recent: recent === wallet.id,
  }));
  const metamask = injected.find((c) => rdnsOf(c).includes(METAMASK_RDNS));
  const ordered = metamask ? [metamask, ...injected.filter((c) => c !== metamask)] : injected;
  if (!metamask) {
    options.push(
      phone
        ? {
            kind: "pair",
            key: "metamask",
            identity: METAMASK,
            target: METAMASK_TARGET,
            recent: recent === "metamask",
          }
        : { kind: "install", key: "metamask", identity: METAMASK, href: METAMASK_DOWNLOAD, recent: false },
    );
  }
  for (const connector of ordered) {
    options.push({
      kind: "injected",
      key: connector.uid,
      identity: {
        id: connector.id,
        name: connector.id === "injected" ? CONNECT.browserWallet : connector.name,
        logo: connector.icon ?? (connector === metamask ? METAMASK.logo : ""),
      },
      connector,
      recent: recent === connector.id,
    });
  }
  options.push({
    kind: "pair",
    key: "walletconnect",
    identity: WALLETCONNECT,
    target: ANY_TARGET,
    recent: false,
  });
  return options;
}

// Who the current pairing is for, so the pairing page shows their logo and name.
let pairing: PairingTarget | null = null;
const pairingListeners = new Set<() => void>();
export function usePairingTarget(): PairingTarget | null {
  return useSyncExternalStore(
    (listener) => {
      pairingListeners.add(listener);
      return () => pairingListeners.delete(listener);
    },
    () => pairing,
    () => null,
  );
}

function setPairing(target: PairingTarget | null) {
  pairing = target;
  for (const listener of pairingListeners) listener();
}

/** Starts pairing for `target`; resolves once the wallet approves (true), or the pairing ends without it. */
export async function pairWallet(target: PairingTarget): Promise<boolean> {
  setPairing(target);
  await connectWalletConnect();
  const session = walletConnectStore.getSnapshot();
  if (session.status !== "connected") return false;
  setActiveSource("walletconnect");
  rememberWallet(target.identity.id);
  markFresh("walletconnect");
  return true;
}

/** "Show a new code": a fresh pairing for the same wallet. */
export function restartPairing(): Promise<boolean> {
  cancelPairing();
  return pairing ? pairWallet(pairing) : Promise.resolve(false);
}

export function stopPairing(): void {
  cancelPairing();
  setPairing(null);
}

/** A browser wallet through wagmi, on the app's network (the wallet is asked to switch, or add Hedera, if needed). */
export async function connectBrowserWallet(connector: Connector, network: Network): Promise<void> {
  await connect(wagmiConfig(), { connector, chainId: CHAIN_ID[network] });
  setActiveSource(`injected:${connector.id}`);
  rememberWallet(connector.id === "injected" ? "metamask" : connector.id);
  markFresh(`injected:${connector.id}`);
}

/** Back to this browser's test account (or the start of a new one, which the caller opens). */
export function chooseTestAccount(): boolean {
  const ready = resumeTestAccount();
  if (ready) setActiveSource("test");
  return ready;
}

/**
 * Disconnect: the wallet's session ends here; the network setting stays (modes.md). `quiet` skips the toast when the
 * caller says something fuller (Forget me's receipt).
 */
export async function disconnectAccount(account: ActiveAccount, { quiet = false } = {}): Promise<void> {
  if (account.source === "test") signOutTestAccount();
  if (account.source === "walletconnect") await disconnectWalletConnect();
  if (account.source === "injected" && account.connector) {
    await disconnect(wagmiConfig(), { connector: account.connector });
  }
  setActiveSource(null);
  if (!quiet) toast(CONNECT.disconnected);
}

/** True when the person declined in their wallet: not an error to show them. */
export function declined(error: unknown): boolean {
  const text = String(error instanceof Error ? error.message : error).toLowerCase();
  return text.includes("rejected") || text.includes("denied") || text.includes("cancel");
}

export function networkName(network: Network | "other"): string {
  return network === "other" ? CONNECT.otherChain : NETWORK_NAMES[network];
}
