"use client";

import { TEST_FAUCETS } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ACCOUNT, READINESS, SPENDING } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { useOnline } from "@/live/online";
import { useDeviceSettings } from "@/settings/store";
import { allowUsdc, getTestFunds } from "@/wallet/account-actions";
import { type ActiveAccount, useSpendingLimit } from "@/wallet/active-account";
import { declined, nativeTarget, pairWallet } from "@/wallet/connect";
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

  if (limit.isError) {
    const unknown = unknownReadiness(network);
    return (
      <section className="mt-5 rounded-16 border border-surface3 p-4">
        <button
          type="button"
          onClick={() => void limit.refetch()}
          className="text-body-3 text-critical underline-offset-2 hover:underline"
        >
          {unknown.copy}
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
          {result.ready ? READINESS.ready : `${doneCount}/${result.steps.length}`}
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
  return (
    <li className="flex min-h-12 items-center gap-3 py-1">
      <span
        aria-hidden
        className={cn(
          "flex size-6 shrink-0 items-center justify-center rounded-full border [&_svg]:size-3.5",
          step.done
            ? "border-transparent bg-success text-white"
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
          <span className="block text-body-4 text-neutral2">{step.detail}</span>
        ) : next && step.condition ? (
          <span className="block text-body-4 text-neutral2">{step.condition.copy}</span>
        ) : null}
      </span>
      {next ? <Fix step={step} account={account} snapshot={snapshot} /> : null}
    </li>
  );
}

/** The next step's fix, run on the account's own signing path; the result is a toast with its HashScan link. */
function Fix({
  step,
  account,
  snapshot,
}: {
  step: ReadinessStep;
  account: ActiveAccount;
  snapshot: AccountSnapshot | null | undefined;
}) {
  const { network } = useDeviceSettings();
  const { setPanelPage } = useShell();
  const session = useWalletConnectSession();
  const online = useOnline();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const test = account.source === "test";
  const signer = { account, network, native: signsNative(account, session.hederaAccounts) };

  const run = async (label: string, action: () => Promise<string | null>) => {
    setBusy(true);
    try {
      const txId = await action();
      if (txId) {
        toast(label, {
          action: {
            label: ACCOUNT.onHashScan,
            onClick: () => window.open(hashscanTx(network, txId), "_blank"),
          },
        });
      }
    } catch (error) {
      if (!declined(error))
        toast.error(READINESS.failed(label), { description: String((error as Error).message ?? error) });
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["account", network] });
      void queryClient.invalidateQueries({ queryKey: ["allowance", network] });
    }
  };

  const fixCopy = step.condition?.fixCopy ?? "";
  const small = { size: "small" as const, variant: "branded" as const, loading: busy, disabled: !online };

  if (step.id === "active") {
    // No account at this address yet: HBAR sent to it makes one (the faucet does it on Testnet).
    if (!snapshot) {
      return network === "testnet" ? (
        <a href={TEST_FAUCETS.hbar} target="_blank" rel="noopener" className="text-button-3 text-accent1">
          {ACCOUNT.getTestHbar}
        </a>
      ) : (
        <Button {...small} onClick={() => setPanelPage("receive")}>
          {ACCOUNT.receive}
        </Button>
      );
    }
    return (
      <Button {...small} onClick={() => void run(READINESS.done.active, () => allowUsdc(signer))}>
        {fixCopy}
      </Button>
    );
  }
  if (step.id === "fees") {
    if (test && account.accountId) {
      const id = account.accountId;
      return (
        <Button
          {...small}
          onClick={() =>
            void run(ACCOUNT.getTestFunds, async () => (await getTestFunds(id)).topUp?.txId ?? null)
          }
        >
          {ACCOUNT.getTestFunds}
        </Button>
      );
    }
    return network === "testnet" ? (
      <a href={TEST_FAUCETS.hbar} target="_blank" rel="noopener" className="text-button-3 text-accent1">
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
      <Button {...small} onClick={() => void run(READINESS.done.usdc, () => allowUsdc(signer))}>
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
