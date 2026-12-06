import type { Brand } from "@/components/logo-cloud";

/**
 * The outside services and assets Kakehiki really works with (facts from the code; the marks' sources are in
 * context/brand/logos/SOURCES.md). A service without a mark there shows its name alone.
 */
export const BRANDS: Brand[] = [
  { name: "Hedera", logo: "hbar", mono: true },
  { name: "Supra oracle", logo: "supra" },
  { name: "SaucerSwap", logo: "saucerswap" },
  { name: "Circle USDC", logo: "usdc" },
  { name: "HashPack", logo: "hashpack.png" },
  { name: "Kabila", logo: "kabila" },
  { name: "MetaMask", logo: "metamask" },
  { name: "WalletConnect", logo: "walletconnect" },
  { name: "HashScan", logo: "hashscan", mono: true },
  { name: "Bitcoin", logo: "btc" },
  { name: "Ethereum", logo: "eth" },
  { name: "OpenAI" },
  { name: "Model Context Protocol" },
];
