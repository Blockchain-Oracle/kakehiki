import { NETWORK_CONFIG, type Network } from "@kakehiki/core";
import { type Chain, createPublicClient, http, type PublicClient } from "viem";
import { hedera, hederaTestnet } from "viem/chains";

/** viem's own Hedera chains (295 and 296), reached through the relay set in NETWORK_CONFIG. */
export const EVM_CHAINS: Record<Network, Chain> = { mainnet: hedera, testnet: hederaTestnet };

/** EIP-170's runtime limit, which Hedera enforces as Ethereum does. */
export const MAX_RUNTIME_BYTES = 24_576;

/** Over this, Hedera refuses a transaction with INDIVIDUAL_TX_GAS_LIMIT_EXCEEDED (docs.hedera.com/evm/development/gas-fees). */
export const MAX_TX_GAS = 15_000_000n;

const clients = new Map<Network, PublicClient>();

/** One read client per network, shared. */
export function publicClient(network: Network): PublicClient {
  let client = clients.get(network);
  if (!client) {
    client = createPublicClient({
      chain: EVM_CHAINS[network],
      transport: http(NETWORK_CONFIG[network].relayUrl),
    });
    clients.set(network, client);
  }
  return client;
}

/** HBAR, from the EVM's 18-decimal weibars, for messages. */
export function weibarsToHbar(weibars: bigint): number {
  return Number(weibars / 10n ** 10n) / 1e8;
}
