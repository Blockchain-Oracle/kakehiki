"use client";

import { TEST_FAUCETS } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { ACCOUNT, FLOW, READINESS, SPENDING, TOP_UP } from "@/copy/web";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { useOnline } from "@/live/online";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import { notify } from "@/shell/alerts";
import { allowUsdc, getTestFunds } from "@/wallet/account-actions";
import { type ActiveAccount, useSpendingLimit } from "@/wallet/active-account";
import { nativeTarget, pairWallet } from "@/wallet/connect";
import { NATIVE_WALLETS } from "@/wallet/constants";
import type { AccountSnapshot } from "@/wallet/mirror";
import { type ReadinessStep, readiness, unknownReadiness } from "@/wallet/readiness";
import { hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { disconnectWalletConnect } from "@/wallet/walletconnect-session";
import { useShell } from "../shell-state";

/**
 * "Ready to call": the four things a first round needs, ticked as the mirror node confirms them, in order. Only the
 * next one offers its fix (activate, HBAR for fees, allow USDC, the spending limit); the rest wait for it. Words and
 * fixes come from the availability graph, the same ones the ticket shows.
 */
export function ReadinessCard({
  account,
  snapshot,
}: {
  account: ActiveAccount;
  snapshot: AccountSnapshot | null | undefined;
}) {
  const { network } = useDeviceSettings();
  const session = useWalletConnectSession();
  const limit = useSpendingLimit(snapshot?.accountId ?? account.accountId);
  const result = readiness({
    account,
    network,
    snapshot,
    limit: limit.data,
    sessionHasHedera: session.hederaAccounts.length > 0,
  });
  const next = result.steps.find((step) => !step.done);
  const doneCount = result.steps.filter((step) => step.done).length;
  const stepCount = result.steps.length + (result.blocker ? 1 : 0);
  const online = useOnline();

  // Offline, or a read that failed: what's cached may be out of date, so readiness is unknown, never a stale "Ready".
  if (!online || limit.isError) {
    const unknown = unknownReadiness(network);
    return (
      <section className="mt-5 rounded-16 border border-surface3 p-4">
        <button
          type="button"
          disabled={!online}
          onClick={() => void limit.refetch()}
          className="text-body-3 text-critical underline-offset-2 enabled:hover:underline disabled:text-neutral2"
        >
          {online ? unknown.copy : READINESS.offline}
        </button>
      </section>
    );
  }

  return (
    <section className="mt-5 rounded-16 border border-surface3 p-4">
      <div className="flex items-center justify-between pb-2">
        <h3 className="text-subheading-2 text-neutral1">{READINESS.title}</h3>
        <span
          className={cn(
            "rounded-6 px-1.5 py-0.5 text-body-4",
            result.ready ? "bg-success/12 text-success" : "bg-surface2 text-neutral2",
          )}
        >
          {result.ready ? READINESS.ready : READINESS.progress(doneCount, stepCount)}
        </span>
      </div>
      {result.blocker && result.blocker.id === "hashpack-reconnect" ? (
        <Reconnect copy={result.blocker.copy} />
      ) : null}
      <ol className="flex flex-col">
        {result.steps.map((step) => (
          <StepRow
            key={step.id}
            step={step}
            account={account}
            snapshot={snapshot}
            next={step === next && !result.blocker}
          />
        ))}
      </ol>
      {result.note ? <p className="pt-2 text-body-4 text-neutral2">{result.note.copy}</p> : null}
    </section>
  );
}

function StepRow({
  step,
  account,
  snapshot,
  next,
}: {
  step: ReadinessStep;
  account: ActiveAccount;
  snapshot: AccountSnapshot | null | undefined;
  next: boolean;
}) {
  const money = useMoney();
  const { network } = useDeviceSettings();
  const flow = useMoneyAction({ network, accountId: account.accountId, action: "allow-usdc" });
  return (
    <li className="py-1">
      <div className="flex min-h-12 items-center gap-3">
        <span
          aria-hidden
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-full border [&_svg]:size-3.5",
            step.done
              ? "border-transparent bg-success text-on-fill"
              : next
                ? "border-accent1"
                : "border-surface3",
          )}
        >
          {step.done ? <Check strokeWidth={3} /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-body-2", step.done || next ? "text-neutral1" : "text-neutral2")}>
            {READINESS.steps[step.id]}
            <span className="sr-only">{step.done ? " ✓" : ""}</span>
          </span>
          {step.done && step.detail ? (
            <span className="block text-body-4 text-neutral2">{money(step.detail)}</span>
          ) : next && step.condition ? (
            <span className="block text-body-4 text-neutral2">{step.condition.copy}</span>
          ) : null}
          {next ? (
            <span className="mt-2 flex">
              <Fix step={step} account={account} snapshot={snapshot} flow={flow} />
            </span>
          ) : null}
        </span>
      </div>
      {next ? (
        <FlowStatus phase={flow.phase} wallet={account.source === "test" ? null : account.wallet.name} />
      ) : null}
    </li>
  );
}

/**
 * The next step's fix, run on the account's own signing path through the shared flow (Allow USDC, which also
 * activates a new account), or a link to where the fix lives; the result is a toast with its HashScan link.
 */
function Fix({
  step,
  account,
  snapshot,
  flow,
}: {
  step: ReadinessStep;
  account: ActiveAccount;
  snapshot: AccountSnapshot | null | undefined;
  flow: ReturnType<typeof useMoneyAction>;
}) {
  const { network } = useDeviceSettings();
  const { setPanelPage } = useShell();
  const session = useWalletConnectSession();
  const online = useOnline();
  const queryClient = useQueryClient();
  const clock = useClock();
  const [topping, setTopping] = useState(false);
  const test = account.source === "test";
  const signer = { account, network, native: signsNative(account, session.hederaAccounts) };

  const allow = (done: string) =>
    void flow.run(
      {
        action: "allow-usdc",
        network,
        account,
        token: "USDC",
        prepare: () => allowUsdc(signer),
      },
      { done, failed: READINESS.failed(READINESS.steps.usdc) },
    );

  // Test funds come from Kakehiki's funder, not this account: the funder sends them and Activity shows its transfer.
  // Any Testnet account gets them, a wallet someone brought as well as our test account (capped per address and day).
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
        external: txId ? { label: FLOW.onHashScan, url: hashscanTx(network, txId) } : undefined,
      });
    } catch (error) {
      notify({
        title: READINESS.failed(ACCOUNT.getTestFunds),
        body: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTopping(false);
      void queryClient.invalidateQueries({ queryKey: ["account", network] });
    }
  };

  const fixCopy = step.condition?.fixCopy ?? "";
  const locked = flow.busy || flow.phase?.phase === "unknown" || flow.phase?.phase === "checking-last";
  const small = {
    size: "small" as const,
    variant: "branded" as const,
    loading: flow.busy || topping,
    disabled: !online || locked,
  };

  if (step.id === "active") {
    // No account at this address yet: HBAR sent to it makes one (the faucet does it on Testnet).
    if (!snapshot) {
      return network === "testnet" ? (
        <a href={TEST_FAUCETS.hbar} target="_blank" rel="noopener" className="text-button-3 text-accent1-ink">
          {fixCopy}
        </a>
      ) : (
        <Button {...small} onClick={() => setPanelPage("receive")}>
          {fixCopy}
        </Button>
      );
    }
    return (
      <Button {...small} onClick={() => allow(READINESS.done.active)}>
        {fixCopy}
      </Button>
    );
  }
  if (step.id === "fees") {
    if (network === "testnet" && account.accountId) {
      const id = account.accountId;
      return (
        <Button {...small} onClick={() => void topUp(id)}>
          {ACCOUNT.getTestFunds}
        </Button>
      );
    }
    return network === "testnet" ? (
      <a href={TEST_FAUCETS.hbar} target="_blank" rel="noopener" className="text-button-3 text-accent1-ink">
        {fixCopy}
      </a>
    ) : (
      <Button {...small} onClick={() => setPanelPage("receive")}>
        {fixCopy}
      </Button>
    );
  }
  if (step.id === "usdc") {
    return (
      <Button {...small} onClick={() => allow(READINESS.done.usdc)}>
        {fixCopy}
      </Button>
    );
  }
  return (
    <Button {...small} loading={false} onClick={() => setPanelPage("spending")}>
      {test ? SPENDING.set : fixCopy}
    </Button>
  );
}

/** HashPack paired without its Hedera side: reconnect by QR so it can sign Hedera transactions. */
function Reconnect({ copy }: { copy: string }) {
  const { setPanelPage } = useShell();
  const hashpack = NATIVE_WALLETS[0];
  return (
    <div className="mb-2 flex items-center gap-3 rounded-12 bg-warning-secondary p-3">
      <p className="flex-1 text-body-3 text-neutral1">{copy}</p>
      <Button
        variant="warning"
        size="small"
        onClick={() => {
          void disconnectWalletConnect().then(() => {
            setPanelPage("pairing");
            void pairWallet(nativeTarget(hashpack));
          });
        }}
      >
        {READINESS.reconnect}
      </Button>
    </div>
  );
}
