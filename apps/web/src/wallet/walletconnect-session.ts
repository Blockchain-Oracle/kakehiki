/**
 * The WalletConnect session: HashPack and Kabila (native Hedera, HIP-820) and EVM phone wallets
 * (eip155 on chains 296/295), all through one HederaProvider from @hashgraph/hedera-wallet-connect,
 * a WalletConnect UniversalProvider that speaks both namespaces. Our own connect panel renders the
 * pairing link (QR on desktop, deep link on phones), so no wallet modal is involved. The library
 * loads on first use only; a return visit with a saved session restores it.
 */
import type { HederaProvider } from "@hashgraph/hedera-wallet-connect";
import { NETWORK_CONFIG } from "@kakehiki/core";
import {
  EIP155_NAMESPACE,
  HEDERA_NAMESPACE,
  requireProjectId,
  WALLETCONNECT_SESSION_FLAG,
  walletMetadata,
} from "./constants";

export type SessionStatus = "idle" | "restoring" | "pairing" | "connected" | "error";

export interface SessionState {
  status: SessionStatus;
  /** CAIP-10 Hedera accounts the wallet approved, e.g. "hedera:testnet:0.0.12345". */
  hederaAccounts: readonly string[];
  /** CAIP-10 EVM accounts the wallet approved, e.g. "eip155:296:0xabc…". */
  evmAccounts: readonly string[];
  /** WalletConnect pairing link while pairing; shown as a QR or opened as a deep link. */
  pairingUri?: string;
  /** The wallet on the other end, as it names itself. */
  peer?: { name: string; icon?: string };
  error?: string;
}

const INITIAL: SessionState = { status: "idle", hederaAccounts: [], evmAccounts: [] };
let state: SessionState = INITIAL;
const listeners = new Set<() => void>();

function update(next: Partial<SessionState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

/** For useSyncExternalStore. The server snapshot is always "idle". */
export const walletConnectStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot: (): SessionState => state,
  getServerSnapshot: (): SessionState => INITIAL,
};

let providerPromise: Promise<HederaProvider> | undefined;

function sessionAccounts(provider: HederaProvider) {
  const namespaces = provider.session?.namespaces;
  const metadata = provider.session?.peer.metadata;
  return {
    hederaAccounts: [...(namespaces?.hedera?.accounts ?? [])],
    evmAccounts: [...(namespaces?.eip155?.accounts ?? [])],
    peer: metadata ? { name: metadata.name, icon: metadata.icons[0] } : undefined,
  };
}

function forget() {
  localStorage.removeItem(WALLETCONNECT_SESSION_FLAG);
  update({ ...INITIAL });
}

function loadProvider(): Promise<HederaProvider> {
  providerPromise ??= import("@hashgraph/hedera-wallet-connect")
    .then(async ({ HederaProvider }) => {
      const provider = await HederaProvider.init({
        projectId: requireProjectId(),
        metadata: walletMetadata(),
      });
      // The wallet ended the session (disconnected from its side, or it expired).
      provider.on("session_delete", forget);
      provider.on("accountsChanged", () => update(sessionAccounts(provider)));
      return provider;
    })
    .catch((error: unknown) => {
      providerPromise = undefined;
      throw error;
    });
  return providerPromise;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The provider once a session exists, for signing. Undefined while not connected. */
export async function connectedProvider(): Promise<HederaProvider | undefined> {
  if (state.status !== "connected") return undefined;
  return loadProvider();
}

/** Restores a saved session on a return visit. Loads nothing for a browser that never connected. */
export async function restoreWalletConnectSession(): Promise<void> {
  if (state.status !== "idle" || !localStorage.getItem(WALLETCONNECT_SESSION_FLAG)) return;
  update({ status: "restoring" });
  try {
    const accounts = sessionAccounts(await loadProvider());
    if (accounts.hederaAccounts.length || accounts.evmAccounts.length) {
      update({ status: "connected", ...accounts });
    } else {
      forget();
    }
  } catch (error) {
    update({ status: "error", error: message(error) });
  }
}

/** Starts pairing. `pairingUri` appears in the state as soon as the relay hands it out. */
export async function connectWalletConnect(): Promise<void> {
  if (state.status === "pairing" || state.status === "connected") return;
  update({ status: "pairing", pairingUri: undefined, error: undefined });
  try {
    const provider = await loadProvider();
    const onUri = (uri: string) => update({ pairingUri: uri });
    provider.on("display_uri", onUri);
    try {
      await provider.connect({
        optionalNamespaces: {
          hedera: {
            chains: [...HEDERA_NAMESPACE.chains],
            methods: [...HEDERA_NAMESPACE.methods],
            events: [...HEDERA_NAMESPACE.events],
          },
          eip155: {
            chains: [...EIP155_NAMESPACE.chains],
            methods: [...EIP155_NAMESPACE.methods],
            events: [...EIP155_NAMESPACE.events],
            // Reads (gas estimates, receipts) go to Hedera's relay, not through the wallet.
            rpcMap: {
              "eip155:296": NETWORK_CONFIG.testnet.relayUrl,
              "eip155:295": NETWORK_CONFIG.mainnet.relayUrl,
            },
          },
        },
      });
    } finally {
      provider.removeListener("display_uri", onUri);
    }
    const accounts = sessionAccounts(provider);
    if (!accounts.hederaAccounts.length && !accounts.evmAccounts.length) {
      throw new Error("The wallet approved no Hedera account");
    }
    localStorage.setItem(WALLETCONNECT_SESSION_FLAG, "1");
    update({ status: "connected", ...accounts, pairingUri: undefined });
  } catch (error) {
    // A pairing the person cancelled is not an error to show them.
    if (state.status === "idle") return;
    update({ status: "error", pairingUri: undefined, error: message(error) });
  }
}

/** Closes the QR: stops waiting for the wallet. */
export function cancelPairing(): void {
  if (state.status !== "pairing") return;
  update({ status: "idle", pairingUri: undefined });
  void providerPromise?.then((provider) => provider.abortPairingAttempt());
}

export async function disconnectWalletConnect(): Promise<void> {
  const provider = await providerPromise;
  try {
    if (provider?.session) await provider.disconnect();
  } finally {
    forget();
  }
}
