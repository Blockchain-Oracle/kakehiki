/**
 * Wallet connection constants. Kept free of wallet library imports so reading them never pulls the
 * WalletConnect bundle into the first page load.
 */

/** Reown Cloud project id (WalletConnect relay). Public: it ships in the browser bundle. */
export const REOWN_PROJECT_ID = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID ?? "";

export function requireProjectId(): string {
  if (!REOWN_PROJECT_ID) throw new Error("NEXT_PUBLIC_REOWN_PROJECT_ID is not set at build time");
  return REOWN_PROJECT_ID;
}

/**
 * What a wallet shows on its "connect to this site?" screen. The url must be the page's origin.
 * On the server (prerender) there is no origin and no connection is ever made, so it is left empty.
 */
export function walletMetadata() {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return {
    name: "Kakehiki",
    description: "Call 5- and 15-minute crypto rounds with the AI agents you make, on Hedera.",
    url: origin,
    icons: [`${origin}/icon.png`],
  };
}

/**
 * What a WalletConnect pairing asks for. Both are optional, so each wallet approves what it speaks:
 * HashPack and Kabila approve both, an EVM phone wallet (MetaMask mobile) approves eip155 only.
 * `hedera` is HIP-820 (native transactions); `eip155` is Hedera's EVM on chains 296 and 295.
 */
export const HEDERA_NAMESPACE = {
  chains: ["hedera:testnet", "hedera:mainnet"],
  methods: [
    "hedera_getNodeAddresses",
    "hedera_executeTransaction",
    "hedera_signMessage",
    "hedera_signAndExecuteQuery",
    "hedera_signAndExecuteTransaction",
    "hedera_signTransaction",
  ],
  events: ["chainChanged", "accountsChanged"],
} as const;

export const EIP155_NAMESPACE = {
  chains: ["eip155:296", "eip155:295"],
  methods: [
    "eth_sendTransaction",
    "eth_signTransaction",
    "personal_sign",
    "eth_signTypedData_v4",
    "wallet_switchEthereumChain",
    "wallet_addEthereumChain",
  ],
  events: ["chainChanged", "accountsChanged"],
} as const;

/** Set while this browser holds a WalletConnect session, so a return visit restores it. */
export const WALLETCONNECT_SESSION_FLAG = "kakehiki.wallet.walletconnect";

/**
 * Native Hedera wallets, from the WalletConnect directory (api.web3modal.org/getWallets, read
 * 4 Dec 2026). Both list hedera:mainnet, hedera:testnet, eip155:295 and eip155:296.
 * The extension's direct-connect button is not used (hedera-wallet-connect #670): desktop pairs by QR
 * or by pasting the link into the extension; phones open the app by deep link. `rdns` is the id each
 * extension also announces as an EVM wallet (EIP-6963), so the panel lists it once, as native.
 */
export const NATIVE_WALLETS = [
  {
    id: "hashpack",
    name: "HashPack",
    directoryId: "a29498d225fa4b13468ff4d6cf4ae0ea4adcbd95f07ce8a843a1dee10b632f3f",
    rdns: "com.hashpack.wallet",
    deepLink: "hashpack://",
    universalLink: "https://link.hashpack.app",
    appStore: "https://apps.apple.com/app/id6444389849",
    playStore: "https://play.google.com/store/apps/details?id=app.hashpack.wallet.twa",
    chromeStore: "https://chrome.google.com/webstore/detail/hashpack/gjagmgiddbbciopjhllkdnddhcglnemk",
  },
  {
    id: "kabila",
    name: "Kabila",
    directoryId: "c40c24b39500901a330a025938552d70def4890fffe9bd315046bd33a2ece24d",
    rdns: "app.kabila.wallet",
    deepLink: "kabila-wallet://",
    universalLink: "https://wallet.kabila.app",
    appStore: "https://apps.apple.com/app/id6467106529",
    playStore: "https://play.google.com/store/apps/details?id=wallet.kabila.app",
    chromeStore: "https://chromewebstore.google.com/detail/kabila-wallet/cnoepnljjcacmnjnopbhjelpmfokpijm",
  },
] as const;

export type NativeWallet = (typeof NATIVE_WALLETS)[number];

/** A wallet's deep link carrying a WalletConnect pairing URI (the format WalletConnect wallets read). */
export function pairingDeepLink(wallet: NativeWallet, pairingUri: string): string {
  return `${wallet.deepLink}wc?uri=${encodeURIComponent(pairingUri)}`;
}
