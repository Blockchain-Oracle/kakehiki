"use client";

import { Plus, Settings } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { ACCOUNT, CONNECT, PANEL, SYSTEM } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { IconButton } from "@/kit/icon-button";
import { useIsPhone } from "@/kit/use-media-query";
import { WalletLogo } from "@/kit/wallet-logo";
import { useOnline } from "@/live/online";
import { useDeviceSettings } from "@/settings/store";
import { useConnections } from "@/wallet/active-account";
import {
  chooseTestAccount,
  connectBrowserWallet,
  nativeTarget,
  pairWallet,
  useWalletOptions,
  type WalletOption,
} from "@/wallet/connect";
import { useShell } from "../shell-state";

/**
 * The panel before anything is connected: every wallet in one grouped list (HashPack and Kabila by QR or app, MetaMask
 * and other browser wallets, any phone wallet), then on Testnet a test account that needs no wallet. Each row shows
 * its own progress; a failure stays in the panel with Try again.
 */
export function ConnectPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { setPanelPage, closePanel, setTestAccountOpen } = useShell();
  const { network } = useDeviceSettings();
  const phone = useIsPhone();
  const online = useOnline();
  const { all } = useConnections();
  // Only what would add an account: a browser wallet not yet connected, a QR or app wallet while no WalletConnect
  // session is live (there is one at a time), the test account while it isn't listed.
  const sessionLive = all.some((account) => account.source === "walletconnect");
  const options = useWalletOptions(phone).filter((option) =>
    option.kind === "injected"
      ? !all.some((account) => account.key === `injected:${option.connector.id}`)
      : option.kind === "install" || !sessionLive,
  );
  const offerTest = network === "testnet" && !all.some((account) => account.source === "test");
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<WalletOption | null>(null);

  const choose = async (option: WalletOption) => {
    setFailed(null);
    if (option.kind === "install") {
      window.open(option.href, "_blank", "noopener");
      return;
    }
    if (option.kind === "native" || option.kind === "pair") {
      setPanelPage("pairing");
      void pairWallet(option.kind === "native" ? nativeTarget(option.wallet) : option.target);
      return;
    }
    setPending(option.key);
    try {
      await connectBrowserWallet(option.connector, network);
    } catch {
      // Declined or broken, the connection didn't finish: it says so here, with Try again, never silently.
      setFailed(option);
    } finally {
      setPending(null);
    }
  };

  const chooseTest = () => {
    if (chooseTestAccount()) {
      toast(CONNECT.switched(CONNECT.testAccountName));
      return;
    }
    closePanel();
    setTestAccountOpen(true);
  };

  if (failed) {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <WalletLogo name={failed.identity.name} logo={failed.identity.logo} size={48} />
        <h2 className="text-subheading-1">{CONNECT.failedTitle}</h2>
        <p className="text-body-3 text-neutral2">{CONNECT.failedBody}</p>
        <div className="flex w-full gap-2 pt-2">
          <Button emphasis="secondary" fill onClick={() => setFailed(null)}>
            {PANEL.close}
          </Button>
          <Button variant="branded" fill onClick={() => void choose(failed)}>
            {CONNECT.tryAgain}
          </Button>
        </div>
      </div>
    );
  }

  // Switch wallet's list with everything already connected: nothing left to add.
  if (embedded && options.length === 0 && !offerTest) return null;

  return (
    <div>
      {embedded ? (
        <h3 className="flex items-center gap-2 pb-3 text-body-3 text-neutral2 [&_svg]:size-4">
          <Plus />
          {ACCOUNT.addWallet}
        </h3>
      ) : (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-subheading-1">{CONNECT.title}</h2>
          <IconButton label={PANEL.settings} size="small" onClick={() => setPanelPage("settings")}>
            <Settings />
          </IconButton>
        </div>
      )}
      {!online && options.length > 0 ? (
        <p className="pb-2 text-body-3 text-neutral2">{CONNECT.offline}</p>
      ) : null}
      <ul className={cn("overflow-hidden rounded-16 bg-surface2", options.length === 0 && "hidden")}>
        {options.map((option, index) => (
          <Fragment key={option.key}>
            {index > 0 ? <li aria-hidden className="mx-4 h-px bg-surface3" /> : null}
            <li>
              <WalletRow
                option={option}
                pending={pending === option.key}
                disabled={!online || (pending !== null && pending !== option.key)}
                onChoose={() => void choose(option)}
              />
            </li>
          </Fragment>
        ))}
      </ul>
      {offerTest ? (
        <>
          <div className="my-3 flex items-center gap-3 text-body-3 text-neutral2">
            <span className="h-px flex-1 bg-surface3" />
            {CONNECT.or}
            <span className="h-px flex-1 bg-surface3" />
          </div>
          <Button variant="branded" emphasis="secondary" fill disabled={!online} onClick={chooseTest}>
            {CONNECT.testAccount}
            <span className="font-normal opacity-80">
              · {online ? CONNECT.testAccountHint : SYSTEM.offline}
            </span>
          </Button>
        </>
      ) : null}
      {embedded ? null : (
        <p className="mt-4 text-center text-body-4 text-neutral2">
          <Legal />
        </p>
      )}
    </div>
  );
}

function WalletRow({
  option,
  pending,
  disabled,
  onChoose,
}: {
  option: WalletOption;
  pending: boolean;
  disabled: boolean;
  onChoose: () => void;
}) {
  const hint =
    option.kind === "native"
      ? CONNECT.nativeHint
      : option.kind === "pair" && option.key === "walletconnect"
        ? CONNECT.anyWalletHint
        : null;
  const tag = option.recent
    ? CONNECT.recent
    : option.kind === "injected"
      ? CONNECT.detected
      : option.kind === "install"
        ? CONNECT.install
        : null;
  return (
    <button
      type="button"
      disabled={disabled}
      aria-busy={pending || undefined}
      onClick={onChoose}
      className={cn(
        "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface3",
        "disabled:pointer-events-none disabled:opacity-60",
      )}
    >
      <WalletLogo name={option.identity.name} logo={option.identity.logo} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body-2 text-neutral1">{option.identity.name}</span>
        {hint ? <span className="block text-body-4 text-neutral2">{hint}</span> : null}
      </span>
      {pending ? (
        <span
          aria-hidden
          className="size-4 animate-spin rounded-full border-2 border-neutral2 border-r-transparent"
        />
      ) : tag ? (
        <span
          className={cn(
            "rounded-6 px-1.5 py-0.5 text-body-4",
            option.recent ? "bg-accent2 text-accent1" : "bg-surface3 text-neutral2",
          )}
        >
          {tag}
        </span>
      ) : null}
    </button>
  );
}

/** "By connecting you agree to the Terms and Privacy", with both as links. */
function Legal() {
  const [before, rest = ""] = CONNECT.legal.split("{terms}");
  const [middle, after = ""] = rest.split("{privacy}");
  return (
    <>
      {before}
      <Link href="/terms" className="text-neutral1 underline-offset-2 hover:underline">
        {CONNECT.terms}
      </Link>
      {middle}
      <Link href="/privacy" className="text-neutral1 underline-offset-2 hover:underline">
        {CONNECT.privacy}
      </Link>
      {after}
    </>
  );
}
