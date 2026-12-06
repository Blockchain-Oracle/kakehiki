"use client";

import type { ComponentProps } from "react";
import { useSyncExternalStore } from "react";
import { ACTIVITY, NAV, TEST_ACCOUNT_COPY } from "@/copy/web";
import { useActivity } from "@/flow/use-money-action";
import { shortAddress } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { buttonClass } from "@/kit/button";
import { cn } from "@/kit/cn";
import { useDeviceSettings } from "@/settings/store";
import type { ActiveAccount } from "@/wallet/active-account";
import { testAccountStore } from "@/wallet/test-account";

/**
 * The nav's wallet button, which opens the account panel: "Get started" (pink) with nothing connected, your avatar and
 * `0.0.x` once something is ("1 pending", spinning, while an action is unsettled), and "Reconnecting your wallet…"
 * while a saved wallet comes back after a reload (never an error). It takes the trigger props the panel hands it, so it opens the popover or the phone sheet.
 */
export function WalletButton({
  active,
  restoring,
  className,
  ...props
}: { active: ActiveAccount | null; restoring: boolean } & ComponentProps<"button">) {
  const test = useSyncExternalStore(
    testAccountStore.subscribe,
    testAccountStore.getSnapshot,
    testAccountStore.getServerSnapshot,
  );
  const { network } = useDeviceSettings();
  // The same query as the panel's latest rows, so opening the panel costs no second read.
  const activity = useActivity(network, active?.accountId ?? null, 3);
  const pending = activity.data?.pending ?? 0;

  if (active) {
    const id = active.accountId ?? shortAddress(active.evmAddress ?? "");
    return (
      <button
        type="button"
        {...props}
        className={cn(
          "flex min-h-10 max-w-48 min-w-0 items-center gap-2 rounded-full py-1 pr-3 pl-1 max-sm:pr-1 text-button-3 text-neutral1 transition-colors hover:bg-surface2 data-[popup-open]:bg-surface2",
          className,
        )}
      >
        <span className="shrink-0">
          <AccountAvatar seed={active.accountId ?? active.evmAddress ?? active.key} size={28} />
        </span>
        {pending > 0 ? (
          <span className="flex min-w-0 items-center gap-1.5 text-accent1-ink">
            <span
              aria-hidden
              className="size-3.5 shrink-0 animate-spin rounded-full border-2 border-accent1 border-r-transparent"
            />
            <span className="truncate">{ACTIVITY.pending(pending)}</span>
            <span className="sr-only"> · {id}</span>
          </span>
        ) : (
          <span className="truncate font-mono max-sm:sr-only">{id}</span>
        )}
      </button>
    );
  }

  const busy = restoring || test.status === "creating";
  if (busy) {
    return (
      <button
        type="button"
        {...props}
        aria-busy
        aria-label={restoring ? NAV.reconnecting : TEST_ACCOUNT_COPY.making}
        className={cn(buttonClass({ emphasis: "secondary", size: "small" }), "max-w-full", className)}
      >
        <span
          aria-hidden
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-neutral2 border-r-transparent"
        />
        {/* The full words from 640 px; a short label on phones, where the nav has room for about ten letters. */}
        <span aria-hidden className="truncate max-sm:hidden">
          {restoring ? NAV.reconnecting : TEST_ACCOUNT_COPY.making}
        </span>
        <span aria-hidden className="truncate sm:hidden">
          {restoring ? NAV.reconnectingShort : TEST_ACCOUNT_COPY.makingShort}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      {...props}
      className={cn(buttonClass({ variant: "branded", size: "small" }), "max-sm:px-3", className)}
    >
      {NAV.getStarted}
    </button>
  );
}
