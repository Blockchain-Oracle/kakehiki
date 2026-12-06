"use client";

import type { Network } from "@kakehiki/core";
import type { Signer } from "@/wallet/account-actions";
import { type ActiveAccount, useConnections } from "@/wallet/active-account";
import { signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";

/**
 * The connected account as a treasury signer: `native` when it signs Hedera transactions (a test account, or
 * HashPack/Kabila's Hedera side), which creating and proposing need; an EVM wallet can still approve (HIP-755).
 */
export function useTreasurySigner(network: Network): {
  active: ActiveAccount | null;
  restoring: boolean;
  signer: Signer | null;
  /** The wallet's name for "Confirm in …", or null for the test account (it signs in this browser). */
  wallet: string | null;
} {
  const { active, restoring } = useConnections();
  const session = useWalletConnectSession();
  if (!active) return { active: null, restoring, signer: null, wallet: null };
  return {
    active,
    restoring,
    signer: { account: active, network, native: signsNative(active, session.hederaAccounts) },
    wallet: active.source === "test" ? null : active.wallet.name,
  };
}
