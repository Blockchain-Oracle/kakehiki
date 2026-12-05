"use client";

import { condition, HBAR_DECIMALS, NETWORK_NAMES, TEST_FAUCETS } from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import { Check, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ACCOUNT, SEND } from "@/copy/web";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { formatHbar, formatUsdc, shortAddress, toUnits, USDC_DECIMALS } from "@/format";
import { Button, buttonClass } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Segmented } from "@/kit/segmented";
import { TokenLogo } from "@/kit/token-logo";
import { useOnline } from "@/live/online";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import { canReceive, maxSendable, type SendToken, sendFunds } from "@/wallet/account-actions";
import { type ActiveAccount, useAccountSnapshot } from "@/wallet/active-account";
import { readAccount } from "@/wallet/mirror";
import { hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { useShell } from "../shell-state";
import { PageHeader } from "./page-header";

const TOKENS: readonly SendToken[] = ["HBAR", "USDC", "WHBAR"];
const ID = /^0\.0\.\d+$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
const CHECK_AFTER_MS = 400;

/**
 * Send from the account, through the shared flow on its own signing path (the test key here, or the wallet): pick
 * HBAR, USDC or WHBAR, an amount with Max (net of the fee), a destination checked as you type (format, not this
 * account, exists, can hold it); the main button names the action or what's missing; review, then the sent line with
 * its HashScan link. An address with no account yet has nothing to send, and says how it gets one.
 */
export function SendPage({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const online = useOnline();
  const money = useMoney();
  const { closePanel, setPanelPage } = useShell();
  const session = useWalletConnectSession();
  const snapshot = useAccountSnapshot(account);
  const flow = useMoneyAction({ network, accountId: account.accountId, action: "send" });
  const wallet = account.source === "test" ? null : account.wallet.name;
  const [token, setToken] = useState<SendToken>("HBAR");
  const [amountText, setAmountText] = useState("");
  const [to, setTo] = useState("");
  const [debounced, setDebounced] = useState("");
  const [step, setStep] = useState<"form" | "review">("form");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(to.trim()), CHECK_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [to]);

  // WHBAR only when there is some to send; everyone can send HBAR and USDC.
  const offered = TOKENS.filter(
    (symbol) => symbol !== "WHBAR" || (snapshot.data?.whbar ?? BigInt(0)) > BigInt(0),
  );
  // WHBAR is HBAR wrapped by SaucerSwap: the same 8 decimals.
  const decimals = token === "USDC" ? USDC_DECIMALS : HBAR_DECIMALS;
  const format = (units: bigint) => (token === "USDC" ? formatUsdc(units) : formatHbar(units));
  const max = snapshot.data ? maxSendable(snapshot.data, token) : BigInt(0);
  const units = toUnits(amountText, decimals);
  const tooMuch = units !== null && units > max;

  const wellFormed = ID.test(debounced) || EVM.test(debounced);
  const self =
    debounced === account.accountId || debounced.toLowerCase() === (account.evmAddress ?? "").toLowerCase();
  const destination = useQuery({
    queryKey: ["account", network, debounced.toLowerCase()],
    queryFn: () => readAccount(network, debounced),
    enabled: wellFormed && !self,
    staleTime: 10_000,
  });
  const target = destination.data;
  let toHint: { text: string; ok: boolean; confirmed?: boolean } | null = null;
  if (debounced && !wellFormed) toHint = { text: SEND.badFormat, ok: false };
  else if (self) toHint = { text: SEND.self, ok: false };
  else if (wellFormed && destination.isPending) toHint = { text: SEND.checking, ok: true };
  else if (destination.isError) toHint = { text: SEND.unknown, ok: false };
  else if (wellFormed && target === null)
    toHint = { text: token === "HBAR" ? SEND.noAccount : SEND.noAccountToken, ok: token === "HBAR" };
  else if (target && !canReceive(target, token)) toHint = { text: SEND.cantHold(token), ok: false };
  else if (target) toHint = { text: SEND.found(token), ok: true, confirmed: true };

  // The main button names what's missing until the send is ready (the graph's rule: every "can't" says why).
  // The token can't arrive there yet, but HBAR can (it also creates an account at an EVM address): offer it.
  const hbarInstead =
    token !== "HBAR" &&
    wellFormed &&
    !self &&
    !destination.isPending &&
    !destination.isError &&
    toHint?.ok === false
      ? !target || !canReceive(target, token)
      : false;
  let reason: string | null = null;
  if (!online) reason = SEND.offline;
  else if (units === null || units <= BigInt(0)) reason = SEND.enterAmount;
  else if (tooMuch) reason = SEND.tooMuch;
  else if (!debounced || debounced !== to.trim()) reason = to.trim() ? SEND.checking : SEND.enterRecipient;
  else if (!toHint?.ok || destination.isPending)
    reason = destination.isPending ? SEND.checking : SEND.cantSend;
  const shownTo = EVM.test(debounced) ? shortAddress(debounced) : debounced;

  const send = () => {
    if (units === null) return;
    const native = signsNative(account, session.hederaAccounts);
    void flow.run(
      {
        action: "send",
        network,
        account,
        token,
        amount: units,
        to: debounced,
        prepare: () =>
          sendFunds({ account, network, native }, debounced, token, units, target?.evmAddress ?? null),
      },
      { done: SEND.sent(format(units), token, shownTo), failed: SEND.failed },
    );
  };

  // No account at this address yet: nothing to send, and the way it gets one.
  if (snapshot.data === null) {
    const missing = condition("account-not-created", network);
    return (
      <div>
        <PageHeader title={SEND.title} back="main" />
        <p className="text-body-2 text-neutral1">{missing.copy}</p>
        <div className="pt-4">
          {network === "testnet" ? (
            <a
              href={TEST_FAUCETS.hbar}
              target="_blank"
              rel="noopener"
              className={buttonClass({ variant: "branded", fill: true })}
            >
              {missing.fixCopy}
            </a>
          ) : (
            <ReceiveButton label={missing.fixCopy ?? ACCOUNT.receive} />
          )}
        </div>
      </div>
    );
  }

  if (flow.phase?.phase === "done" && units !== null) {
    const txId = flow.phase.txId;
    return (
      <div>
        <PageHeader title={SEND.title} back="main" />
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <CircleCheck className="size-12 text-success" />
          <p className="text-subheading-1 text-neutral1">{SEND.sent(format(units), token, shownTo)}</p>
          <a
            href={hashscanTx(network, txId)}
            target="_blank"
            rel="noopener"
            className="text-body-3 text-accent1-ink"
          >
            {ACCOUNT.onHashScan}
          </a>
        </div>
        <div className="flex gap-2">
          <Link
            href="/portfolio/activity"
            onClick={closePanel}
            className={buttonClass({ emphasis: "secondary", fill: true })}
          >
            {SEND.seeActivity}
          </Link>
          <Button variant="branded" fill onClick={() => setPanelPage("main")}>
            {SEND.done}
          </Button>
        </div>
      </div>
    );
  }

  if (step === "review" && units !== null) {
    // Locked while it's in a wallet or on its way; a failure, a decline or a lock leaves Back and Send again.
    const locked = flow.busy || flow.phase?.phase === "unknown";
    return (
      <div>
        <PageHeader title={SEND.reviewTitle} back="main" />
        <div className="flex items-center justify-between gap-3 pb-4">
          <div className="min-w-0">
            <p className="text-body-3 text-neutral2">{SEND.youSend}</p>
            <p className="truncate text-heading-2 text-neutral1 tabular-nums">
              {format(units)} {token}
            </p>
          </div>
          <TokenLogo symbol={token} className="size-10" />
        </div>
        <dl className="flex flex-col gap-2 border-t border-surface3 pt-3 text-body-3">
          <Row label={SEND.toLabel} value={<span className="font-mono">{shownTo}</span>} />
          <Row
            label={SEND.fromLabel}
            value={
              <span className="font-mono">{account.accountId ?? shortAddress(account.evmAddress ?? "")}</span>
            }
          />
          <Row label={SEND.networkLabel} value={NETWORK_NAMES[network]} />
          <Row label={SEND.feeLabel} value={SEND.feeValue} />
        </dl>
        <div className="mt-4 flex gap-2">
          <Button emphasis="secondary" fill disabled={locked} onClick={() => setStep("form")}>
            {SEND.back}
          </Button>
          <Button
            variant="branded"
            fill
            loading={flow.busy}
            disabled={!online || locked || flow.phase?.phase === "checking-last"}
            onClick={send}
          >
            {SEND.confirm}
          </Button>
        </div>
        <FlowStatus phase={flow.phase} wallet={wallet} onRetry={send} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={SEND.title} back="main" />
      <div className="flex flex-col gap-4">
        <Segmented
          label={SEND.token}
          value={token}
          onValueChange={setToken}
          options={offered.map((symbol) => ({
            value: symbol,
            label: symbol,
            icon: <TokenLogo symbol={symbol} />,
          }))}
        />
        <label className="flex flex-col gap-1">
          <span className="text-body-3 text-neutral2">{SEND.amount}</span>
          <span
            className={cn(
              "flex items-center gap-2 rounded-16 border bg-surface2 px-3",
              tooMuch ? "border-critical" : "border-transparent",
            )}
          >
            <input
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={amountText}
              onChange={(event) => setAmountText(event.target.value)}
              className="min-h-14 min-w-0 flex-1 bg-transparent text-heading-3 text-neutral1 tabular-nums outline-none placeholder:text-neutral3"
            />
            <span className="text-body-2 text-neutral2">{token}</span>
            <Button
              size="xsmall"
              emphasis="secondary"
              onClick={() => setAmountText(format(max).replace(/,/g, ""))}
            >
              {SEND.max}
            </Button>
          </span>
          <span className={cn("text-body-4", tooMuch ? "text-critical" : "text-neutral2")}>
            {tooMuch ? SEND.tooMuch : SEND.available(money(format(max)), token)}
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-body-3 text-neutral2">{SEND.to}</span>
          <input
            autoComplete="off"
            spellCheck={false}
            placeholder={SEND.toPlaceholder}
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="min-h-12 rounded-16 bg-surface2 px-3 font-mono text-body-2 text-neutral1 outline-none placeholder:font-sans placeholder:text-neutral3 focus:ring-1 focus:ring-neutral3"
          />
          {toHint ? (
            <span
              className={cn(
                "flex items-center gap-1 text-body-4",
                toHint.confirmed ? "text-success" : toHint.ok ? "text-neutral2" : "text-critical",
              )}
              aria-live="polite"
            >
              {toHint.confirmed ? <Check aria-hidden className="size-3.5 shrink-0" /> : null}
              {toHint.text}
            </span>
          ) : null}
          {hbarInstead ? (
            <button
              type="button"
              onClick={() => setToken("HBAR")}
              className="self-start rounded-8 text-button-3 text-accent1-ink underline-offset-2 hover:underline"
            >
              {SEND.sendHbarInstead}
            </button>
          ) : null}
        </label>
        <Button variant="branded" fill disabled={reason !== null} onClick={() => setStep("review")}>
          {reason ?? SEND.review}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-neutral2">{label}</dt>
      <dd className="min-w-0 truncate text-right text-neutral1">{value}</dd>
    </div>
  );
}

function ReceiveButton({ label }: { label: string }) {
  const { setPanelPage } = useShell();
  return (
    <Button variant="branded" fill onClick={() => setPanelPage("receive")}>
      {label}
    </Button>
  );
}
