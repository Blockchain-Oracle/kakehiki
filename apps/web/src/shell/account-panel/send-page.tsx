"use client";

import { HBAR_DECIMALS } from "@kakehiki/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { ACCOUNT, SEND, SPENDING } from "@/copy/web";
import { formatHbar, formatUsdc, shortAddress, toUnits, USDC_DECIMALS } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Segmented } from "@/kit/segmented";
import { useOnline } from "@/live/online";
import { useDeviceSettings } from "@/settings/store";
import { canReceive, maxSendable, type SendToken, sendFunds } from "@/wallet/account-actions";
import { type ActiveAccount, useAccountSnapshot } from "@/wallet/active-account";
import { declined } from "@/wallet/connect";
import { readAccount } from "@/wallet/mirror";
import { hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { PageHeader } from "./page-header";

const TOKENS = [
  { value: "HBAR" as const, label: "HBAR" },
  { value: "USDC" as const, label: "USDC" },
  { value: "WHBAR" as const, label: "WHBAR" },
];
const ID = /^0\.0\.\d+$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;
const CHECK_AFTER_MS = 400;

/**
 * Send from the account, signed by its own path (the test key here, or the wallet): pick HBAR, USDC or WHBAR, an amount
 * with Max (net of the fee), a destination checked as you type (format, not this account, exists, can hold it), review,
 * then the sent line with its HashScan link.
 */
export function SendPage({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const online = useOnline();
  const queryClient = useQueryClient();
  const session = useWalletConnectSession();
  const snapshot = useAccountSnapshot(account);
  const wallet = account.source === "test" ? null : account.wallet.name;
  const [token, setToken] = useState<SendToken>("HBAR");
  const [amountText, setAmountText] = useState("");
  const [to, setTo] = useState("");
  const [debounced, setDebounced] = useState("");
  const [step, setStep] = useState<"form" | "review" | "done">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txId, setTxId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(to.trim()), CHECK_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [to]);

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
  let toHint: { text: string; ok: boolean } | null = null;
  if (debounced && !wellFormed) toHint = { text: SEND.badFormat, ok: false };
  else if (self) toHint = { text: SEND.self, ok: false };
  else if (wellFormed && destination.isPending) toHint = { text: SEND.checking, ok: true };
  else if (destination.isError) toHint = { text: SEND.unknown, ok: false };
  else if (wellFormed && target === null)
    toHint = { text: token === "HBAR" ? SEND.noAccount : SEND.noAccountToken, ok: token === "HBAR" };
  else if (target && !canReceive(target, token)) toHint = { text: SEND.cantHold(token), ok: false };
  else if (target) toHint = { text: SEND.found, ok: true };

  const ready =
    online &&
    units !== null &&
    units > BigInt(0) &&
    !tooMuch &&
    wellFormed &&
    debounced === to.trim() &&
    toHint?.ok === true &&
    !destination.isPending;
  const shownTo = EVM.test(debounced) ? shortAddress(debounced) : debounced;

  const send = async () => {
    if (units === null) return;
    setBusy(true);
    setError(null);
    try {
      const native = signsNative(account, session.hederaAccounts);
      const id = await sendFunds({ account, network, native }, debounced, token, units);
      setTxId(id);
      setStep("done");
    } catch (failure) {
      // Declined in the wallet: back to the review as it was, no error.
      if (!declined(failure)) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["account", network] });
    }
  };

  if (step === "done" && units !== null) {
    return (
      <div>
        <PageHeader title={SEND.title} back="main" />
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <CircleCheck className="size-12 text-success" />
          <p className="text-subheading-1 text-neutral1">{SEND.sent(format(units), token, shownTo)}</p>
          {txId ? (
            <a
              href={hashscanTx(network, txId)}
              target="_blank"
              rel="noopener"
              className="text-body-3 text-accent1"
            >
              {ACCOUNT.onHashScan}
            </a>
          ) : null}
        </div>
      </div>
    );
  }

  if (step === "review" && units !== null) {
    return (
      <div>
        <PageHeader title={SEND.reviewTitle} back="main" />
        <div className="rounded-16 bg-surface2 p-4">
          <p className="text-heading-3 text-neutral1 tabular-nums">{SEND.sending(format(units), token)}</p>
          <p className="pt-1 text-body-2 text-neutral1">{SEND.toLine(shownTo)}</p>
          <p className="pt-3 text-body-4 text-neutral2">{SEND.fee}</p>
        </div>
        {error ? (
          <p role="alert" className="pt-3 text-body-3 text-critical">
            {SEND.failed} · {error}
          </p>
        ) : null}
        <div className="mt-4 flex gap-2">
          <Button emphasis="secondary" fill disabled={busy} onClick={() => setStep("form")}>
            {SEND.back}
          </Button>
          <Button variant="branded" fill loading={busy} disabled={!online} onClick={() => void send()}>
            {SEND.confirm}
          </Button>
        </div>
        {busy && wallet ? (
          <p className="pt-3 text-center text-body-4 text-neutral2">{SPENDING.signIn(wallet)}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={SEND.title} back="main" />
      <div className="flex flex-col gap-4">
        <Segmented label={SEND.token} value={token} onValueChange={setToken} options={TOKENS} />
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
            {tooMuch ? SEND.tooMuch : SEND.available(format(max), token)}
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
              className={cn("text-body-4", toHint.ok ? "text-neutral2" : "text-critical")}
              aria-live="polite"
            >
              {toHint.text}
            </span>
          ) : null}
        </label>
        <Button variant="branded" fill disabled={!ready} onClick={() => setStep("review")}>
          {SEND.review}
        </Button>
      </div>
    </div>
  );
}
