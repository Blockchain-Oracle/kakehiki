/**
 * The wallets the panel lists, with their real logos (`/public/logos`, sources in context/brand/logos/SOURCES.md).
 * Native Hedera wallets pair over WalletConnect; browser wallets come from EIP-6963 through wagmi and bring their own
 * icon. HashPack and Kabila also announce an EVM provider; the panel lists them once, as native, by `rdns`.
 */

import { LOGO_DATA } from "@/kit/logo-data";
import { NATIVE_WALLETS, type NativeWallet } from "./constants";

export interface WalletIdentity {
  id: string;
  name: string;
  /** A path under /public, or the data URI a browser wallet announces. */
  logo: string;
}

export const NATIVE_LOGOS: Record<NativeWallet["id"], string> = {
  hashpack: LOGO_DATA.hashpack,
  kabila: LOGO_DATA.kabila,
};

export const METAMASK: WalletIdentity = { id: "metamask", name: "MetaMask", logo: LOGO_DATA.metamask };
export const WALLETCONNECT: WalletIdentity = {
  id: "walletconnect",
  name: "WalletConnect",
  logo: LOGO_DATA.walletconnect,
};
export const TEST_WALLET: WalletIdentity = { id: "test", name: "Test account", logo: "" };

export const NATIVE_RDNS: ReadonlySet<string> = new Set(NATIVE_WALLETS.map((w) => w.rdns));

export function nativeIdentity(wallet: NativeWallet): WalletIdentity {
  return { id: wallet.id, name: wallet.name, logo: NATIVE_LOGOS[wallet.id] };
}

/** The wallet behind a WalletConnect session, from the name its peer reports. */
export function identityFromPeer(peer: { name: string; icon?: string } | undefined): WalletIdentity {
  const known = NATIVE_WALLETS.find((w) => peer?.name.toLowerCase().includes(w.id));
  if (known) return nativeIdentity(known);
  if (peer?.name.toLowerCase().includes("metamask")) return METAMASK;
  return {
    id: "walletconnect",
    name: peer?.name ?? WALLETCONNECT.name,
    logo: peer?.icon ?? WALLETCONNECT.logo,
  };
}
