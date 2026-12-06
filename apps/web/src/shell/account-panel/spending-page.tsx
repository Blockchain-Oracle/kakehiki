"use client";

import { condition, SPENDING_LIMIT } from "@kakehiki/core";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { ACCOUNT, SPENDING } from "@/copy/web";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { formatUsdc, toUnits, USDC_DECIMALS } from "@/format";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { useOnline } from "@/live/online";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import { setSpendingLimit, vault } from "@/wallet/account-actions";
import { type ActiveAccount, useAccountSnapshot, useSpendingLimit } from "@/wallet/active-account";
import { signsNative } from "@/wallet/sign";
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
  const money = useMoney();
  const snapshot = useAccountSnapshot(account);
  const accountId = snapshot.data?.accountId ?? account.accountId;
  const flow = useMoneyAction({ network, accountId, action: "spending-limit" });
  const limit = useSpendingLimit(accountId);
  const [editing, setEditing] = useState(false);
  const [preset, setPreset] = useState<number | "custom">(SPENDING_LIMIT.defaultUsd);
  const [custom, setCustom] = useState("");
  const [kind, setKind] = useState<"set" | "revoke">("set");
  const signer = { account, network, native: signsNative(account, session.hederaAccounts) };
  const wallet = account.source === "test" ? null : account.wallet.name;

  const chosen = preset === "custom" ? toUnits(custom, USDC_DECIMALS) : BigInt(preset) * UNIT;
  const valid = chosen !== null && chosen > ZERO && chosen <= BigInt(SPENDING_LIMIT.maxUsd) * UNIT;

  // Through the shared flow: written down first, one change at a time, a slow mirror reads "checking".
  const apply = async (units: bigint, next: "set" | "revoke") => {
    setKind(next);
    const end = await flow.run(
      {
        action: "spending-limit",
        network,
        account,
        token: "USDC",
        amount: units,
        to: "vault",
        prepare: () => setSpendingLimit(signer, units),
      },
      { done: next === "set" ? SPENDING.done(formatUsdc(units)) : SPENDING.revoked, failed: SPENDING.failed },
    );
    if (end.phase === "done") {
      setEditing(false);
      flow.reset();
    }
  };
  const busy = flow.busy ? kind : null;
  // Another change still unsettled (here or in another tab), or this one's result not yet known: one at a time.
  const held = flow.phase?.phase === "checking-last" || flow.phase?.phase === "unknown";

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
          <Button size="xsmall" emphasis="secondary" onClick={() => void limit.refetch()}>
            <RefreshCw aria-hidden />
            {ACCOUNT.retry}
          </Button>
        ) : current === undefined ? (
          <span aria-hidden className="h-5 w-24 animate-pulse rounded-8 bg-skeleton" />
        ) : (
          <span className="shrink-0 text-body-2 text-neutral1 tabular-nums">
            {has ? SPENDING.current(money(formatUsdc(current))) : SPENDING.none}
          </span>
        )}
      </div>

      {editing ? (
        <div className="mt-4 flex flex-col gap-3">
          <fieldset aria-label={SPENDING.title} className="grid grid-cols-4 gap-2">
            <legend className="pb-2 text-body-4 text-neutral2">{SPENDING.inUsdc}</legend>
            {[...SPENDING_LIMIT.presetsUsd, "custom" as const].map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={preset === option}
                onClick={() => setPreset(option)}
                className={cn(
                  "min-h-9 rounded-full border px-3 text-button-3 transition-colors",
                  preset === option
                    ? "border-accent1 bg-accent2 text-accent1-ink"
                    : "border-surface3 text-neutral1 hover:bg-surface2",
                )}
              >
                {option === "custom" ? SPENDING.custom : SPENDING.preset(option)}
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
          {valid && chosen !== null && snapshot.data?.usdc != null && chosen > snapshot.data.usdc ? (
            <p className="text-body-4 text-neutral2">{SPENDING.overHoldings}</p>
          ) : null}
          <div className="flex gap-2">
            <Button emphasis="secondary" fill disabled={busy !== null} onClick={() => setEditing(false)}>
              {SPENDING.cancel}
            </Button>
            <Button
              variant="branded"
              fill
              loading={busy === "set"}
              disabled={!valid || !online || held}
              onClick={() => {
                if (chosen !== null) void apply(chosen, "set");
              }}
            >
              {SPENDING.confirm(valid && chosen !== null ? formatUsdc(chosen) : "…")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <Button
            emphasis="secondary"
            size="small"
            disabled={!online || held}
            onClick={() => setEditing(true)}
          >
            {has ? SPENDING.change : SPENDING.set}
          </Button>
          {has ? (
            <Button
              variant="critical"
              emphasis="tertiary"
              size="small"
              loading={busy === "revoke"}
              disabled={!online || held}
              onClick={() => void apply(ZERO, "revoke")}
            >
              {SPENDING.revoke}
            </Button>
          ) : null}
        </div>
      )}
      <FlowStatus
        phase={flow.phase}
        wallet={wallet}
        onRetry={() => {
          if (kind === "revoke") void apply(ZERO, "revoke");
          else if (chosen !== null) void apply(chosen, "set");
        }}
      />
    </div>
  );
}
