"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { WagmiProvider } from "wagmi";
import { connect, disconnect, getConnections } from "wagmi/actions";
import { rememberJudgeCode, restoreTestAccount } from "./test-account";
import { wagmiConfig } from "./wagmi-config";
import { WALLETCONNECT_CONNECTOR_ID } from "./walletconnect-connector";
import { restoreWalletConnectSession, walletConnectStore } from "./walletconnect-session";

/** wagmi (browser EVM wallets) and the app's one query cache; restores a saved WalletConnect session and test account. */
export function WalletProvider({ children }: { children: ReactNode }) {
  const [config] = useState(wagmiConfig);
  const [queryClient] = useState(() => new QueryClient());

  useEffect(() => {
    rememberJudgeCode();
    void restoreWalletConnectSession();
    void restoreTestAccount();
  }, []);

  // The session's EVM accounts join wagmi (so contract calls take one path) and leave it when the session ends.
  useEffect(() => {
    const sync = () => {
      const session = walletConnectStore.getSnapshot();
      const connector = config.connectors.find((c) => c.id === WALLETCONNECT_CONNECTOR_ID);
      if (!connector) return;
      const joined = getConnections(config).some((c) => c.connector.id === WALLETCONNECT_CONNECTOR_ID);
      const wants = session.status === "connected" && session.evmAccounts.length > 0;
      if (wants && !joined) void connect(config, { connector }).catch(() => undefined);
      if (!wants && joined) void disconnect(config, { connector }).catch(() => undefined);
    };
    sync();
    return walletConnectStore.subscribe(sync);
  }, [config]);

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}

/** The WalletConnect session (HashPack, Kabila, phone EVM wallets): status, accounts, pairing link. */
export function useWalletConnectSession() {
  return useSyncExternalStore(
    walletConnectStore.subscribe,
    walletConnectStore.getSnapshot,
    walletConnectStore.getServerSnapshot,
  );
}
