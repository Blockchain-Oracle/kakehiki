"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CONNECT, PANEL } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { CopyButton } from "@/kit/copy-button";
import { QrCode } from "@/kit/qr-code";
import { useIsPhone } from "@/kit/use-media-query";
import { WalletLogo } from "@/kit/wallet-logo";
import { restartPairing, stopPairing, usePairingTarget } from "@/wallet/connect";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { useShell } from "../shell-state";
import { PageHeader } from "./page-header";

/** After this long without an answer the code is likely stale: say so and offer a new one. */
const NO_ANSWER_MS = 120_000;
/** A code normally arrives within a second or two; past this the pairing service isn't answering. */
const NO_CODE_MS = 20_000;
/** Get the app sits beside Copy link and looks like it (CopyButton's ghost look). */
const GHOST =
  "inline-flex min-h-9 items-center gap-1.5 rounded-12 border border-surface3 px-3 text-button-3 text-neutral1 transition-colors hover:bg-surface2";

/**
 * Pairing with a wallet over WalletConnect, inside the panel. On a computer: the QR (the wallet's logo in the middle)
 * and the link to paste into the extension. On a phone: the wallet's app opens by itself, with a button if it didn't.
 * It waits until the wallet answers; after two minutes the old code dims under "Show a new code" (on a phone, one
 * "Try again"). A code that never arrives is its own state. Never a third-party modal.
 */
export function PairingPage() {
  const { setPanelPage } = useShell();
  const target = usePairingTarget();
  const session = useWalletConnectSession();
  const phone = useIsPhone();
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [stale, setStale] = useState(false);
  const [late, setLate] = useState(false);
  const opened = useRef<string | null>(null);
  const uri = session.status === "pairing" ? session.pairingUri : undefined;
  const name = target?.identity.name ?? CONNECT.title;
  // Any wallet over WalletConnect: the words say "your wallet", since WalletConnect isn't an app to open.
  const who = target?.identity.id === "walletconnect" ? null : name;
  const expired = stale && Boolean(uri);
  const noCode = late && !uri;

  useEffect(() => {
    if (session.status !== "connected") return;
    setPanelPage("main");
    toast(CONNECT.connected(name));
  }, [session.status, setPanelPage, name]);

  useEffect(() => {
    setStale(false);
    setLate(false);
    const elapsed = Date.now() - startedAt;
    const noAnswer = window.setTimeout(() => setStale(true), NO_ANSWER_MS - elapsed);
    const noCodeYet = window.setTimeout(() => setLate(true), NO_CODE_MS - elapsed);
    return () => {
      window.clearTimeout(noAnswer);
      window.clearTimeout(noCodeYet);
    };
  }, [startedAt]);

  // A phone opens the wallet's app as soon as the link exists, once per code.
  useEffect(() => {
    if (!phone || !uri || !target || opened.current === uri) return;
    opened.current = uri;
    window.location.href = target.deepLink(uri);
  }, [phone, uri, target]);

  const back = () => {
    stopPairing();
    setPanelPage("main");
  };
  const fresh = () => {
    setStartedAt(Date.now());
    void restartPairing();
  };
  const getApp = target?.native
    ? phone
      ? /iPhone|iPad/.test(navigator.userAgent)
        ? target.native.appStore
        : target.native.playStore
      : target.native.chromeStore
    : null;

  if (session.status === "error" || noCode) {
    return (
      <div>
        <PageHeader title={name} back="main" onBack={stopPairing} />
        <div className="flex flex-col items-center gap-3 pb-2 text-center">
          {target ? <WalletLogo name={name} logo={target.identity.logo} size={48} /> : null}
          <h3 className="text-subheading-1">{noCode ? CONNECT.noCode : CONNECT.failedTitle}</h3>
          <p className="text-body-3 text-neutral2">{noCode ? CONNECT.noCodeBody : CONNECT.failedBody}</p>
          <div className="flex w-full gap-2 pt-2">
            <Button emphasis="secondary" fill onClick={back}>
              {PANEL.close}
            </Button>
            <Button variant="branded" fill onClick={fresh}>
              {CONNECT.tryAgain}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title={name} back="main" onBack={stopPairing} />
      <div className="flex flex-col items-center gap-4 text-center">
        {phone ? (
          <div className="relative flex size-24 items-center justify-center">
            {expired ? null : (
              <span aria-hidden className="absolute inset-4 animate-pulse-ring rounded-16 bg-accent2" />
            )}
            <WalletLogo name={name} logo={target?.identity.logo ?? ""} size={48} className="relative" />
          </div>
        ) : uri ? (
          <div className="relative">
            <div
              aria-hidden={expired}
              className={cn("transition-[filter,opacity]", expired && "opacity-25 blur-[3px]")}
            >
              <QrCode value={uri} logo={target?.identity.logo} label={CONNECT.scanTitle(who)} size={232} />
            </div>
            {expired ? (
              <div className="absolute inset-0 flex items-center justify-center">
                <Button variant="branded" size="small" onClick={fresh}>
                  {CONNECT.newCode}
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <div aria-hidden className="flex size-[264px] items-center justify-center rounded-20 bg-surface2">
            <span className="size-6 animate-spin rounded-full border-2 border-neutral2 border-r-transparent" />
          </div>
        )}
        <div>
          <h3 className="text-subheading-2 text-neutral1">
            {phone ? CONNECT.approveIn(who) : CONNECT.scanTitle(who)}
          </h3>
          <p className="text-body-3 text-neutral2" aria-live="polite">
            {expired ? CONNECT.noAnswer : CONNECT.waitingFor(who)}
          </p>
        </div>
        {phone && expired ? (
          <Button variant="branded" fill onClick={fresh}>
            {CONNECT.tryAgain}
          </Button>
        ) : phone && uri && target ? (
          <Button variant="branded" fill onClick={() => (window.location.href = target.deepLink(uri))}>
            {CONNECT.openApp(who)}
          </Button>
        ) : null}
        <div className="flex w-full flex-wrap items-center justify-center gap-2">
          {uri && !expired ? (
            <CopyButton value={uri} label={CONNECT.copyLink} copiedLabel={CONNECT.copied} look="ghost">
              {CONNECT.copyLink}
            </CopyButton>
          ) : null}
          {getApp ? (
            <a href={getApp} target="_blank" rel="noopener" className={GHOST}>
              {CONNECT.getApp(name)}
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
