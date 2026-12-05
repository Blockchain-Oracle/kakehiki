"use client";

import { Check } from "lucide-react";
import { toast } from "sonner";
import { ACCOUNT, CONNECT } from "@/copy/web";
import { shortAddress } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { cn } from "@/kit/cn";
import { setActiveSource, useConnections } from "@/wallet/active-account";
import { networkName } from "@/wallet/connect";
import { useShell } from "../shell-state";
import { ConnectPage } from "./connect-page";
import { PageHeader } from "./page-header";

/**
 * Switch wallet: every account connected here (a wallet and the test account can both be), the active one checked;
 * choosing another makes it the one the app acts as. Below them, the Connect list less what is already connected.
 */
export function WalletsPage() {
  const { setPanelPage } = useShell();
  const { active, all } = useConnections();

  return (
    <div>
      <PageHeader title={ACCOUNT.switchWallet} back="main" />
      <ul className="mb-5 flex flex-col gap-1">
        {all.map((account) => {
          const chosen = account.key === active?.key;
          const id = account.accountId ?? shortAddress(account.evmAddress ?? "");
          return (
            <li key={account.key}>
              <button
                type="button"
                aria-current={chosen || undefined}
                onClick={() => {
                  if (!chosen) {
                    setActiveSource(account.key);
                    toast(CONNECT.switched(id));
                  }
                  setPanelPage("main");
                }}
                className={cn(
                  "-mx-2 flex min-h-14 w-[calc(100%+1rem)] items-center gap-3 rounded-12 px-2 text-left hover:bg-surface2",
                  chosen && "bg-surface2",
                )}
              >
                <AccountAvatar
                  seed={account.accountId ?? account.evmAddress ?? account.key}
                  size={36}
                  badge={account.wallet.logo || undefined}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body-2 text-neutral1">{id}</span>
                  <span className="block text-body-4 text-neutral2">
                    {account.source === "test" ? ACCOUNT.testBadge : account.wallet.name} ·{" "}
                    {networkName(account.walletNetwork)}
                  </span>
                </span>
                {chosen ? <Check className="size-5 text-accent1-ink" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      <ConnectPage embedded />
    </div>
  );
}
