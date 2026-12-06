"use client";

import { VOICE } from "@kakehiki/core";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Download, Landmark, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SETTINGS } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Modal } from "@/kit/sheet";
import { deviceSettings, useDeviceSettings } from "@/settings/store";
import { voiceSettings } from "@/voice/store";
import type { ActiveAccount } from "@/wallet/active-account";
import { disconnectAccount } from "@/wallet/connect";
import { useOwner } from "@/wallet/owner-session";
import { forgetTestAccount } from "@/wallet/test-account";
import { notify } from "../alerts";
import { useShell } from "../shell-state";
import { PageHeader } from "./page-header";
import { Row, Section } from "./settings-parts";

const D = SETTINGS.data;

/**
 * Settings → Data: Export my data (one JSON file of everything Kakehiki keeps for this account) and Forget me, which
 * says what is deleted and what stays on Hedera before it asks for the account ID typed out. Both sign in first.
 */
export function DataPage({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const owner = useOwner(account, network);
  const accountId = account.accountId ?? "";
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [forgetOpen, setForgetOpen] = useState(false);

  const signedIn = async () => owner.signedIn || (await owner.signIn());

  const exportData = async () => {
    setExporting(true);
    setExportError(null);
    try {
      if (!(await signedIn())) return;
      const response = await fetch(`/api/me/export?net=${network}&account=${accountId}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const name =
        response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ??
        `kakehiki-${network}-${accountId}.json`;
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setExportError(`${D.exportFailed} · ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader title={D.title} back="settings" />
      <Section>
        <Row label={D.exportTitle} hint={exportError ?? D.exportHint} className="items-start py-2">
          <Button
            size="small"
            emphasis="secondary"
            loading={exporting || (owner.pending && !forgetOpen)}
            onClick={() => void exportData()}
          >
            <Download aria-hidden />
            {exporting ? D.exporting : D.export}
          </Button>
        </Row>
      </Section>
      <Section>
        <Row label={D.forgetTitle} hint={D.forgetHint} className="items-start py-2">
          <Button size="small" variant="critical" emphasis="tertiary" onClick={() => setForgetOpen(true)}>
            <Trash2 aria-hidden />
            {D.confirm}
          </Button>
        </Row>
      </Section>
      <ForgetModal
        open={forgetOpen}
        onOpenChange={setForgetOpen}
        account={account}
        signedIn={signedIn}
        signingIn={owner.pending}
      />
    </div>
  );
}

function ForgetModal({
  open,
  onOpenChange,
  account,
  signedIn,
  signingIn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: ActiveAccount;
  signedIn: () => Promise<boolean>;
  signingIn: boolean;
}) {
  const { network } = useDeviceSettings();
  const { closePanel, setPanelPage } = useShell();
  const router = useRouter();
  const queryClient = useQueryClient();
  const accountId = account.accountId ?? "";
  const [typed, setTyped] = useState("");
  const [working, setWorking] = useState(false);
  const [refusal, setRefusal] = useState<{
    copy: string;
    href: string | null;
    fixCopy: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim() === accountId && accountId !== "";
  const test = account.source === "test";

  const forgetMe = async () => {
    setWorking(true);
    setRefusal(null);
    setError(null);
    try {
      if (!(await signedIn())) return;
      const response = await fetch("/api/me/forget", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ net: network, account: accountId, confirm: typed.trim() }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        copy?: string;
        fix?: string;
        fixCopy?: string;
      };
      if (response.status === 409 && body.copy) {
        setRefusal({
          copy: body.copy,
          href: body.fix?.startsWith("place:") ? body.fix.slice("place:".length) : null,
          fixCopy: body.fixCopy ?? null,
        });
        return;
      }
      if (!response.ok || !body.ok) throw new Error(`HTTP ${response.status}`);
      // This browser forgets too: the test account's key (only this confirmed account's), the wallet, the settings.
      if (test) await forgetTestAccount();
      await disconnectAccount(account, { quiet: true });
      deviceSettings.set({ theme: "system", hideAmounts: false, sounds: true });
      voiceSettings.set({ voice: VOICE.voices[0], startMuted: false });
      queryClient.clear();
      onOpenChange(false);
      closePanel();
      router.push("/");
      notify({ title: D.receipt });
    } catch {
      setError(D.failed);
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={D.forgetTitle}
      description={D.signedInAs(accountId)}
    >
      <div className="flex flex-col gap-4">
        <List title={D.deleted} items={D.deletedList} icon="deleted" />
        {test ? (
          <div className="flex items-center justify-between gap-3 rounded-12 bg-warning-secondary px-3 py-2">
            <span className="text-body-4 text-warning-ink">{D.testKey}</span>
            <Button
              size="xsmall"
              emphasis="secondary"
              onClick={() => {
                onOpenChange(false);
                setPanelPage("export");
              }}
            >
              {D.exportKeyFirst}
            </Button>
          </div>
        ) : null}
        <List title={D.stays} items={D.staysList} icon="stays" note={D.staysWhy} />
        <label className="flex flex-col gap-1">
          <span className="text-body-3 text-neutral2">{D.confirmLabel(accountId)}</span>
          <input
            autoComplete="off"
            spellCheck={false}
            inputMode="decimal"
            placeholder={accountId}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="min-h-12 rounded-16 bg-surface2 px-3 font-mono text-body-2 text-neutral1 outline-none placeholder:text-neutral3 focus:ring-1 focus:ring-critical"
          />
        </label>
        {refusal ? (
          <div className="flex items-center justify-between gap-3 rounded-12 bg-critical-secondary px-3 py-2">
            <span className="text-body-4 text-critical">{refusal.copy}</span>
            {refusal.href && refusal.fixCopy ? (
              <Button
                size="xsmall"
                emphasis="secondary"
                onClick={() => {
                  onOpenChange(false);
                  closePanel();
                  router.push(refusal.href as string);
                }}
              >
                {refusal.fixCopy}
              </Button>
            ) : null}
          </div>
        ) : null}
        {error ? <p className="text-body-4 text-critical">{error}</p> : null}
        <div className="flex gap-2">
          <Button fill emphasis="secondary" onClick={() => onOpenChange(false)}>
            {D.cancel}
          </Button>
          <Button
            fill
            variant="critical"
            disabled={!matches}
            loading={working || signingIn}
            onClick={() => void forgetMe()}
          >
            {working ? D.working : D.confirm}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function List({
  title,
  items,
  icon,
  note,
}: {
  title: string;
  items: readonly string[];
  icon: "deleted" | "stays";
  note?: string;
}) {
  const Icon = icon === "deleted" ? Check : Landmark;
  return (
    <section>
      <h3 className="pb-1.5 text-body-3 text-neutral1">{title}</h3>
      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2 text-body-4 text-neutral2">
            <Icon
              aria-hidden
              className={cn(
                "mt-0.5 size-3.5 shrink-0",
                icon === "deleted" ? "text-critical" : "text-neutral2",
              )}
            />
            {item}
          </li>
        ))}
      </ul>
      {note ? <p className="pt-1.5 text-body-4 text-neutral3">{note}</p> : null}
    </section>
  );
}
