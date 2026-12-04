"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { WagmiProvider } from "wagmi";
import { createWagmiConfig } from "./wagmi-config";
import { restoreWalletConnectSession, walletConnectStore } from "./walletconnect-session";

/** wagmi (browser EVM wallets) and the app's one query cache; restores a saved WalletConnect session. */
export function WalletProvider({ children }: { children: ReactNode }) {
  const [config] = useState(createWagmiConfig);
  const [queryClient] = useState(() => new QueryClient());

  useEffect(() => {
    void restoreWalletConnectSession();
  }, []);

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
