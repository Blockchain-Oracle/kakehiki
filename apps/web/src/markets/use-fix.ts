"use client";

import { type Condition, type Network, TEST_FAUCETS } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { switchChain } from "wagmi/actions";
import { useClock } from "@/clock/use-clock";
import { ACCOUNT, FLOW, READINESS, TOP_UP } from "@/copy/web";
import { useMoneyAction } from "@/flow/use-money-action";
import { notify } from "@/shell/alerts";
import { useNetworkSwitch } from "@/shell/network-switch";
import { useShell } from "@/shell/shell-state";
import { allowUsdc, canReceive, getTestFunds } from "@/wallet/account-actions";
import type { ActiveAccount } from "@/wallet/active-account";
import { nativeTarget, pairWallet } from "@/wallet/connect";
import { NATIVE_WALLETS } from "@/wallet/constants";
import type { AccountSnapshot } from "@/wallet/mirror";
import { hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { wagmiConfig } from "@/wallet/wagmi-config";
import { disconnectWalletConnect } from "@/wallet/walletconnect-session";

const CHAIN_ID = { testnet: 296, mainnet: 295 } as const;

/**
 * Runs a condition's fix from the ticket, the same fixes the account panel offers: connect, switch the app's or the
 * wallet's network, reconnect HashPack, activate the account, get test funds (from Kakehiki's funder, for our test
 * account and any wallet that has a Testnet account; the faucets only for an address with no account yet), allow USDC first where USDC can't arrive yet, or set the amount the limit allows. A
 * page link inside this series switches the ticket's lane instead of reloading.
 */
export function useFix(input: {
  net: Network;
  account: ActiveAccount | null;
  snapshot: AccountSnapshot | null | undefined;
  setAmount: (text: string) => void;
  setLane: (lane: "live" | "next") => void;
}) {
  const clock = useClock();
  const { net, account, snapshot } = input;
  const { openPanel, setPanelPage } = useShell();
  const { requestSwitch } = useNetworkSwitch();
  const session = useWalletConnectSession();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const flow = useMoneyAction({ network: net, accountId: account?.accountId ?? null, action: "allow-usdc" });
  const [topping, setTopping] = useState(false);

  const allow = (done: string) => {
    if (!account) return;
    const signer = { account, network: net, native: signsNative(account, session.hederaAccounts) };
    void flow.run(
      { action: "allow-usdc", network: net, account, token: "USDC", prepare: () => allowUsdc(signer) },
      { done, failed: READINESS.failed(READINESS.steps.usdc) },
    );
  };

  const topUp = async (accountId: string) => {
    setTopping(true);
    try {
      const answer = await getTestFunds(accountId as `${number}.${number}.${number}`);
      const txId = answer.topUp?.txId ?? null;
      notify({
        title: txId ? ACCOUNT.getTestFunds : READINESS.failed(ACCOUNT.getTestFunds),
        body: txId
          ? undefined
          : answer.nextAt
            ? TOP_UP.nextAt(clock.clock(Date.parse(answer.nextAt)))
            : TOP_UP.notYet,
        external: txId ? { label: FLOW.onHashScan, url: hashscanTx(net, txId) } : undefined,
      });
    } catch (error) {
      notify({
        title: READINESS.failed(ACCOUNT.getTestFunds),
        body: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTopping(false);
      void queryClient.invalidateQueries({ queryKey: ["account", net] });
    }
  };

  const openFaucet = (url: string) => window.open(url, "_blank", "noopener");

  const run = (c: Condition) => {
    const fix = c.fix;
    if (!fix) return;
    if (fix.kind === "connect") {
      openPanel();
      return;
    }
    if (fix.kind === "place") {
      const url = new URL(fix.href, window.location.origin);
      if (url.pathname === pathname && url.searchParams.get("round") === "next") input.setLane("next");
      else router.push(fix.href);
      return;
    }
    const test = account?.source === "test";
    switch (fix.step) {
      case "switch-network":
        requestSwitch(fix.arg === "mainnet" ? "mainnet" : "testnet");
        return;
      case "switch-wallet-network":
        if (account?.connector) {
          void switchChain(wagmiConfig(), { chainId: CHAIN_ID[net], connector: account.connector }).catch(
            () => undefined,
          );
        } else openPanel();
        return;
      case "reconnect-walletconnect":
        void disconnectWalletConnect().then(() => {
          openPanel("pairing");
          void pairWallet(nativeTarget(NATIVE_WALLETS[0]));
        });
        return;
      case "activate":
        allow(READINESS.done.active);
        return;
      case "get-hbar":
        if (net === "testnet" && account?.accountId) void topUp(account.accountId);
        else if (net === "testnet") openFaucet(TEST_FAUCETS.hbar);
        else {
          openPanel();
          setPanelPage("receive");
        }
        return;
      case "add-usdc":
        if (test && account?.accountId) void topUp(account.accountId);
        else if (snapshot && !canReceive(snapshot, "USDC")) allow(READINESS.done.usdc);
        else if (net === "testnet" && account?.accountId) void topUp(account.accountId);
        else if (net === "testnet") openFaucet(TEST_FAUCETS.usdc);
        else {
          openPanel();
          setPanelPage("receive");
        }
        return;
      case "set-amount": {
        const value = Number((fix.arg ?? "").replace(/[^0-9.]/g, ""));
        if (Number.isFinite(value) && value > 0) input.setAmount(value.toFixed(2));
        return;
      }
      default:
        return;
    }
  };

  return { run, busy: flow.busy || topping, phase: flow.phase };
}
