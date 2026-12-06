/**
 * Browser EVM wallets on Hedera (chain 296 testnet, 295 mainnet) through wagmi: MetaMask and any other
 * extension announced over EIP-6963 (wagmi discovers them itself), or window.ethereum. Phone wallets
 * pair over WalletConnect in `walletconnect-session.ts` instead (wagmi's own WalletConnect connector
 * starts its client when the config is created, which would load WalletConnect for every visitor); a
 * connector over that session's EVM accounts puts them on the same wagmi path.
 */
import { NETWORK_CONFIG } from "@kakehiki/core";
import { createConfig, http } from "wagmi";
import { hedera, hederaTestnet } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { walletConnectSession } from "./walletconnect-connector";

/** The one wagmi config, so actions outside React (signing a spending limit) use the same connections. */
let config: ReturnType<typeof createWagmiConfig> | undefined;
export function wagmiConfig() {
  config ??= createWagmiConfig();
  return config;
}

export function createWagmiConfig() {
  return createConfig({
    chains: [hederaTestnet, hedera],
    // EIP-6963 wallets are discovered on top of these; the WalletConnect one follows our own session.
    connectors: [injected(), walletConnectSession()],
    transports: {
      [hederaTestnet.id]: http(NETWORK_CONFIG.testnet.relayUrl),
      [hedera.id]: http(NETWORK_CONFIG.mainnet.relayUrl),
    },
    // Renders the same on the server and the first client pass; the stored connection is restored after.
    ssr: true,
  });
}

declare module "wagmi" {
  interface Register {
    config: ReturnType<typeof createWagmiConfig>;
  }
}
