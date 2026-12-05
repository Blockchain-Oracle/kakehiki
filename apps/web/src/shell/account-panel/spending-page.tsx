"use client";

import { condition, SPENDING_LIMIT } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ACCOUNT, SPENDING } from "@/copy/web";
import { formatUsdc, toUnits, USDC_DECIMALS } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { useOnline } from "@/live/online";
import { useDeviceSettings } from "@/settings/store";
import { setSpendingLimit, vault } from "@/wallet/account-actions";
import { type ActiveAccount, useAccountSnapshot, useSpendingLimit } from "@/wallet/active-account";
import { declined } from "@/wallet/connect";
import { hashscanTx, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { useShell } from "../shell-state";
import { PageHeader } from "./page-header";

const UNIT = BigInt(10) ** BigInt(USDC_DECIMALS);
const ZERO = BigInt(0);

/**
 * Spending limits: what the Kakehiki vault may take from your USDC when you call a round (D33), read from Hedera, with
 * Change ($5 · $20 · $100 · custom) and Revoke, signed by your own wallet (a native allowance in HashPack and Kabila,
 * an ERC-20 approve in MetaMask, the browser's key for the test account). Each agent's budget joins this page with
 * agents.
 */
export function SpendingPage({ account }: { account: ActiveAccount | null }) {
  const { panelPrevious } = useShell();
  const { network } = useDeviceSettings();
  const back = panelPrevious === "settings" ? "settings" : "main";
  const spender = vault(network);

  return (
    <div>
      <PageHeader title={SPENDING.title} back={back} />
      {!spender ? (
        <p className="text-body-3 text-neutral2">{condition("network-not-live", network).copy}</p>
      ) : !account ? (
        <p className="text-body-3 text-neutral2">{condition("no-account", network).copy}</p>
      ) : (
        <VaultLimit account={account} />
      )}
      <p className="pt-5 text-body-4 text-neutral2">{SPENDING.agentsLater}</p>
    </div>
  );
}

function VaultLimit({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const online = useOnline();
  const session = useWalletConnectSession();
  const queryClient = useQueryClient();
  const snapshot = useAccountSnapshot(account);
  const accountId = snapshot.data?.accountId ?? account.accountId;
  const limit = useSpendingLimit(accountId);
  const [editing, setEditing] = useState(false);
  const [preset, setPreset] = useState<number | "custom">(SPENDING_LIMIT.defaultUsd);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState<"set" | "revoke" | null>(null);
  const signer = { account, network, native: signsNative(account, session.hederaAccounts) };
  const wallet = account.source === "test" ? null : account.wallet.name;

  const chosen = preset === "custom" ? toUnits(custom, USDC_DECIMALS) : BigInt(preset) * UNIT;
  const valid = chosen !== null && chosen > ZERO && chosen <= BigInt(SPENDING_LIMIT.maxUsd) * UNIT;

  const apply = async (units: bigint, kind: "set" | "revoke") => {
    setBusy(kind);
    try {
      const txId = await setSpendingLimit(signer, units);
      toast(kind === "set" ? SPENDING.done(formatUsdc(units)) : SPENDING.revoked, {
        action: {
          label: ACCOUNT.onHashScan,
          onClick: () => window.open(hashscanTx(network, txId), "_blank"),
        },
      });
      setEditing(false);
    } catch (error) {
      if (!declined(error)) {
        toast.error(SPENDING.failed, { description: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey: ["allowance", network] });
    }
  };

  const current = limit.data;
  const has = current !== undefined && current > ZERO;
  return (
    <div className="rounded-16 border border-surface3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-body-2 text-neutral1">{SPENDING.vault}</p>
          <p className="text-body-4 text-neutral2">{SPENDING.vaultHint}</p>
        </div>
        {limit.isError ? (
          <button type="button" onClick={() => void limit.refetch()} className="text-body-3 text-critical">
            {ACCOUNT.retry}
          </button>
        ) : current === undefined ? (
          <span aria-hidden className="h-5 w-24 animate-pulse rounded-8 bg-surface2" />
        ) : (
          <span className="shrink-0 text-body-2 text-neutral1 tabular-nums">
            {has ? SPENDING.current(formatUsdc(current)) : SPENDING.none}
          </span>
        )}
      </div>

      {editing ? (
        <div className="mt-4 flex flex-col gap-3">
          <fieldset aria-label={SPENDING.title} className="flex flex-wrap gap-2">
            {[...SPENDING_LIMIT.presetsUsd, "custom" as const].map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={preset === option}
                onClick={() => setPreset(option)}
                className={cn(
                  "min-h-9 rounded-full border px-3 text-button-3 transition-colors",
                  preset === option
                    ? "border-accent1 bg-accent2 text-accent1"
                    : "border-surface3 text-neutral1 hover:bg-surface2",
                )}
              >
                {option === "custom" ? SPENDING.custom : `$${option}`}
              </button>
            ))}
          </fieldset>
          {preset === "custom" ? (
            <span className="flex items-center gap-2 rounded-12 bg-surface2 px-3">
              <input
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                aria-label={SPENDING.custom}
                className="min-h-12 min-w-0 flex-1 bg-transparent text-body-1 text-neutral1 tabular-nums outline-none"
              />
              <span className="text-body-2 text-neutral2">USDC</span>
            </span>
          ) : null}
          <div className="flex gap-2">
            <Button emphasis="secondary" fill disabled={busy !== null} onClick={() => setEditing(false)}>
              {SPENDING.cancel}
            </Button>
            <Button
              variant="branded"
              fill
              loading={busy === "set"}
              disabled={!valid || !online}
              onClick={() => {
                if (chosen !== null) void apply(chosen, "set");
              }}
            >
              {SPENDING.confirm(valid && chosen !== null ? formatUsdc(chosen) : "…")}
            </Button>
          </div>
          {busy === "set" && wallet ? (
            <p className="text-center text-body-4 text-neutral2">{SPENDING.signIn(wallet)}</p>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <Button emphasis="secondary" size="small" disabled={!online} onClick={() => setEditing(true)}>
            {has ? SPENDING.change : SPENDING.set}
          </Button>
          {has ? (
            <Button
              variant="critical"
              emphasis="tertiary"
              size="small"
              loading={busy === "revoke"}
              disabled={!online}
              onClick={() => void apply(ZERO, "revoke")}
            >
              {SPENDING.revoke}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
