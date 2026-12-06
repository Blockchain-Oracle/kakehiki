import { currentDeployment, type Deployment } from "./deployments";
import type { EntityId } from "./ids";

export const NETWORKS = ["testnet", "mainnet"] as const;
export type Network = (typeof NETWORKS)[number];

type Hex = `0x${string}`;

export interface NetworkConfig {
  chainId: number;
  /** Hashio is "for development and testing purposes only" (context/01-hedera-platform/networks-and-endpoints.md). */
  relayUrl: string;
  mirrorUrl: string;
  hashscanUrl: string;
  /** Circle USDC, 6 decimals. Tokens are always picked by id, never by symbol. */
  usdc: EntityId;
  /** SaucerSwap's WHBAR token, 8 decimals. */
  whbar: EntityId;
  supra: { restUrl: string; pullContract: Hex; storageContract: Hex };
  chainlink: { BTC: Hex; ETH: Hex; HBAR: Hex };
  saucerswap: {
    v1Router: EntityId;
    v2SwapRouter: EntityId;
    v2Quoter: EntityId;
    v2Factory: EntityId;
    /** NonfungiblePositionManager: creates pools and holds liquidity positions. */
    v2PositionManager: EntityId;
    whbarHelper: EntityId;
    /**
     * The WHBAR/USDC pool's fee tier, in hundredths of a basis point. Mainnet: SaucerSwap's deepest HBAR/USDC pool
     * (0.0.3964804). Testnet: our own pool at the oracle price, on the same tier, since no pool holds Circle USDC
     * there (spike.md #7; `seed-pool`).
     */
    whbarUsdcFee: number;
  };
  /** Hedera Schedule Service system contract. */
  scheduleService: Hex;
  /** The market's current contracts (deployments.ts); null until the first deploy to this network. */
  contracts: Deployment["contracts"] | null;
}

/**
 * Sources (all read 4 Dec 2026):
 * chain ids, relay and mirror URLs: context/01-hedera-platform/networks-and-endpoints.md;
 * USDC: context/10-build/research/03-hedera-defi-actions.md §6.2;
 * WHBAR, SaucerSwap, Schedule Service: research/03 §1.1 (docs.saucerswap.finance/developers/contracts);
 * Supra: research/02 §2b (docs.supra.com pull-oracle networks); Chainlink proxies: research/02 §1a.
 */
export const NETWORK_CONFIG: Record<Network, NetworkConfig> = {
  testnet: {
    chainId: 296,
    relayUrl: "https://testnet.hashio.io/api",
    mirrorUrl: "https://testnet.mirrornode.hedera.com",
    hashscanUrl: "https://hashscan.io/testnet",
    usdc: "0.0.429274",
    whbar: "0.0.15058",
    supra: {
      restUrl: "https://rpc-testnet-dora-2.supra.com",
      pullContract: "0x6bf7b21145Cbd7BB0b9916E6eB24EDA8A675D7C0",
      storageContract: "0x6Cd59830AAD978446e6cc7f6cc173aF7656Fb917",
    },
    chainlink: {
      BTC: "0x058fE79CB5775d4b167920Ca6036B824805A9ABd",
      ETH: "0xb9d461e0b962aF219866aDfA7DD19C52bB9871b9",
      HBAR: "0x59bC155EB6c6C415fE43255aF66EcF0523c92B4a",
    },
    saucerswap: {
      v1Router: "0.0.19264",
      v2SwapRouter: "0.0.1414040",
      v2Quoter: "0.0.1390002",
      v2Factory: "0.0.1197038",
      v2PositionManager: "0.0.1308184",
      whbarHelper: "0.0.5286055",
      whbarUsdcFee: 1500,
    },
    scheduleService: "0x000000000000000000000000000000000000016b",
    contracts: currentDeployment("testnet")?.contracts ?? null,
  },
  mainnet: {
    chainId: 295,
    relayUrl: "https://mainnet.hashio.io/api",
    mirrorUrl: "https://mainnet.mirrornode.hedera.com",
    hashscanUrl: "https://hashscan.io/mainnet",
    usdc: "0.0.456858",
    whbar: "0.0.1456986",
    supra: {
      restUrl: "https://rpc-mainnet-dora-2.supra.com",
      pullContract: "0x41AB2059bAA4b73E9A3f55D30Dff27179e0eA181",
      storageContract: "0xD02cc7a670047b6b012556A88e275c685d25e0c9",
    },
    chainlink: {
      BTC: "0xaD01E27668658Cc8c1Ce6Ed31503D75F31eEf480",
      ETH: "0xd2D2CB0AEb29472C3008E291355757AD6225019e",
      HBAR: "0xAF685FB45C12b92b5054ccb9313e135525F9b5d5",
    },
    saucerswap: {
      v1Router: "0.0.3045981",
      v2SwapRouter: "0.0.3949434",
      v2Quoter: "0.0.3949424",
      v2Factory: "0.0.3946833",
      v2PositionManager: "0.0.4053945",
      whbarHelper: "0.0.5808826",
      whbarUsdcFee: 1500,
    },
    scheduleService: "0x000000000000000000000000000000000000016b",
    contracts: currentDeployment("mainnet")?.contracts ?? null,
  },
};

/**
 * Tokens on testnet that are named "USDC" but carry instructions aimed at AI agents
 * (research/03 intro). Never accept them anywhere.
 */
export const BLOCKED_TOKENS: readonly EntityId[] = ["0.0.11692495", "0.0.11692678"];
