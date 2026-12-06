"use client";

import { NETWORK_NAMES } from "@kakehiki/core";
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { ACCOUNT, RECEIVE } from "@/copy/web";
import { CopyButton } from "@/kit/copy-button";
import { LOGO_DATA } from "@/kit/logo-data";
import { QrCode } from "@/kit/qr-code";
import { Segmented } from "@/kit/segmented";
import { useDeviceSettings } from "@/settings/store";
import type { ActiveAccount } from "@/wallet/active-account";
import { useAccountSnapshot } from "@/wallet/active-account";
import { PageHeader } from "./page-header";

type Shown = "id" | "evm";

/**
 * Receive: the account ID (what Hedera wallets and exchanges ask for) or the EVM address (what EVM wallets ask for),
 * as a QR and text with copy, and the one warning that matters: send only on this Hedera network.
 */
export function ReceivePage({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const snapshot = useAccountSnapshot(account);
  const accountId = snapshot.data?.accountId ?? account.accountId;
  const evm = snapshot.data?.evmAddress ?? account.evmAddress;
  const [shown, setShown] = useState<Shown>(accountId ? "id" : "evm");
  const value = shown === "id" && accountId ? accountId : (evm ?? "");
  const options = [
    ...(accountId ? [{ value: "id" as const, label: RECEIVE.accountId }] : []),
    ...(evm ? [{ value: "evm" as const, label: RECEIVE.evmAddress }] : []),
  ];

  return (
    <div>
      <PageHeader title={RECEIVE.title} back="main" />
      <div className="flex flex-col items-center gap-4">
        {options.length > 1 ? (
          <Segmented label={RECEIVE.title} value={shown} onValueChange={setShown} options={options} />
        ) : null}
        {value ? (
          <QrCode value={value} logo={LOGO_DATA.hbar} label={`${RECEIVE.title} · ${value}`} size={200} />
        ) : null}
        <div className="flex w-full items-center gap-2 rounded-16 bg-surface2 p-3">
          <p className="min-w-0 flex-1 break-all font-mono text-body-3 text-neutral1">{value}</p>
          <CopyButton
            value={value}
            label={shown === "id" ? ACCOUNT.copyId : ACCOUNT.copyAddress}
            copiedLabel={ACCOUNT.copied}
          />
        </div>
        <p className="flex items-center justify-center gap-2 rounded-12 bg-warning-secondary px-3 py-2 text-body-3 text-neutral1">
          <TriangleAlert aria-hidden className="size-4 shrink-0 text-warning" />
          {RECEIVE.only(NETWORK_NAMES[network])}
        </p>
      </div>
    </div>
  );
}
