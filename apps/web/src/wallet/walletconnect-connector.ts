/**
 * A wagmi connector over the WalletConnect session's eip155 accounts, so a contract call from a phone EVM wallet (or
 * HashPack's EVM side) goes through the same wagmi path as MetaMask. It never pairs by itself: the session in
 * `walletconnect-session.ts` does that, and WalletProvider connects this connector once the session has an EVM
 * account. Requests go to the session's HederaProvider on the chosen chain; reads go to Hedera's relay (its rpcMap).
 */
import { type Address, getAddress, numberToHex } from "viem";
import { createConnector } from "wagmi";
import { hedera, hederaTestnet } from "wagmi/chains";
import { connectedProvider, walletConnectStore } from "./walletconnect-session";

export const WALLETCONNECT_CONNECTOR_ID = "kakehiki-walletconnect";

const CHAINS = [hederaTestnet, hedera] as const;

/** The session's EVM accounts on one chain (`eip155:296:0xabc…`). */
function accountsOn(chainId: number): Address[] {
  return walletConnectStore
    .getSnapshot()
    .evmAccounts.map((caip) => caip.split(":"))
    .filter(([, chain, address]) => Number(chain) === chainId && address)
    .map(([, , address]) => getAddress(address as string));
}

function sessionChains(): number[] {
  const chains = walletConnectStore.getSnapshot().evmAccounts.map((caip) => Number(caip.split(":")[1]));
  return [...new Set(chains)];
}

interface Eip1193 {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
  on(): void;
  removeListener(): void;
}

export function walletConnectSession() {
  let chainId: number = hederaTestnet.id;
  let unsubscribe: (() => void) | undefined;

  const provider: Eip1193 = {
    async request({ method, params }) {
      if (method === "eth_chainId") return numberToHex(chainId);
      if (method === "eth_accounts" || method === "eth_requestAccounts") return accountsOn(chainId);
      const session = await connectedProvider();
      if (!session) throw new Error("The wallet isn't connected");
      return session.request({ method, params: params as never }, `eip155:${chainId}`);
    },
    on() {},
    removeListener() {},
  };

  return createConnector<Eip1193>((config) => {
    // Follows the session: new accounts, or the wallet ending it.
    function watch() {
      unsubscribe?.();
      let before = accountsOn(chainId).join();
      unsubscribe = walletConnectStore.subscribe(() => {
        const snapshot = walletConnectStore.getSnapshot();
        if (snapshot.status !== "connected" || !snapshot.evmAccounts.length) {
          unsubscribe?.();
          unsubscribe = undefined;
          config.emitter.emit("disconnect");
          return;
        }
        const now = accountsOn(chainId);
        if (now.join() !== before) {
          before = now.join();
          config.emitter.emit("change", { accounts: now });
        }
      });
    }

    return {
      id: WALLETCONNECT_CONNECTOR_ID,
      name: "WalletConnect",
      type: "walletConnect",
      async connect(parameters) {
        const chains = sessionChains();
        const wanted = parameters?.chainId;
        chainId = wanted && chains.includes(wanted) ? wanted : (chains[0] ?? hederaTestnet.id);
        const accounts = accountsOn(chainId);
        if (!accounts.length) throw new Error("The wallet approved no EVM account");
        watch();
        // wagmi types the result by whether capabilities were asked for; this connector never reports any.
        return { accounts: accounts as never, chainId };
      },
      async disconnect() {
        // Ending the session is the panel's Disconnect (walletconnect-session); this only stops following it.
        unsubscribe?.();
        unsubscribe = undefined;
      },
      async getAccounts() {
        return accountsOn(chainId);
      },
      async getChainId() {
        return chainId;
      },
      async getProvider() {
        return provider;
      },
      async isAuthorized() {
        const snapshot = walletConnectStore.getSnapshot();
        return snapshot.status === "connected" && snapshot.evmAccounts.length > 0;
      },
      async switchChain({ chainId: next }) {
        const chain = CHAINS.find((c) => c.id === next);
        if (!chain || !sessionChains().includes(next))
          throw new Error("The wallet didn't approve that network");
        chainId = next;
        config.emitter.emit("change", { chainId: next, accounts: accountsOn(next) });
        return chain;
      },
      onAccountsChanged(accounts) {
        config.emitter.emit("change", { accounts: accounts.map((a) => getAddress(a)) });
      },
      onChainChanged(id) {
        config.emitter.emit("change", { chainId: Number(id) });
      },
      onDisconnect() {
        config.emitter.emit("disconnect");
      },
    };
  });
}
