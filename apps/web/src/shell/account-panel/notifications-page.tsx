"use client";

import { PUSH_KIND_COPY, PUSH_KINDS } from "@kakehiki/core";
import { useEffect, useState } from "react";
import { SETTINGS } from "@/copy/web";
import { Switch } from "@/kit/switch";
import { useDeviceSettings } from "@/settings/store";
import type { ActiveAccount } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";
import { askNotificationPermission, needsHomeScreen, usePush, usePushAmountsSync } from "@/wallet/push";
import { PageHeader } from "./page-header";
import { Note, Row, Section } from "./settings-parts";

const P = SETTINGS.push;

/**
 * Settings → Notifications (A1): pushes on this device for this wallet, then each kind on or off (asks, guardian risk,
 * treasury signatures, an agent stopped, round results, winnings, the weekly summary) and quiet hours. Choices live on
 * this device's subscription, so the worker writes each push for it; amounts follow Hide amounts.
 */
export function NotificationsPage({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const owner = useOwner(account, network);
  const push = usePush(account.accountId ?? null, network);
  usePushAmountsSync(push);
  const [homeScreen, setHomeScreen] = useState(false);
  useEffect(() => setHomeScreen(needsHomeScreen()), []);

  const on = push.state === "on" && !!push.prefs;
  const hint = push.error
    ? `${SETTINGS.notificationsFailed} · ${push.error}`
    : (owner.error ?? SETTINGS.notificationsHint[push.state]);

  return (
    <div>
      <PageHeader title={P.title} back="settings" />
      {homeScreen ? (
        <div className="mb-4">
          <Note tone="warning">{P.homeScreen}</Note>
        </div>
      ) : null}
      <Section>
        <Row label={P.device} hint={hint}>
          <Switch
            label={P.device}
            checked={push.state === "on"}
            disabled={
              push.state === "denied" || push.state === "unsupported" || push.pending || owner.pending
            }
            onCheckedChange={(next) => {
              if (!next) {
                void push.turnOff();
                return;
              }
              const asked = askNotificationPermission();
              void (async () => {
                if ((await asked) === "granted" && !owner.signedIn && !(await owner.signIn())) return;
                await push.turnOn();
              })();
            }}
          />
        </Row>
        {push.state === "denied" ? <Note>{P.deniedHow}</Note> : null}
      </Section>
      {on && push.prefs ? (
        <>
          <Section title={P.kinds}>
            {PUSH_KINDS.map((kind) => {
              const copy = PUSH_KIND_COPY[kind];
              const prefs = push.prefs;
              const checked = prefs?.kinds.includes(kind) ?? false;
              return (
                <Row key={kind} label={copy.label} hint={copy.hint}>
                  <Switch
                    label={copy.label}
                    checked={checked}
                    onCheckedChange={(want) => {
                      if (!prefs) return;
                      const kinds = want ? [...prefs.kinds, kind] : prefs.kinds.filter((k) => k !== kind);
                      void push.setPrefs({ kinds: PUSH_KINDS.filter((k) => kinds.includes(k)) });
                    }}
                  />
                </Row>
              );
            })}
          </Section>
          <Section>
            <Row label={P.quiet} hint={P.quietHint}>
              <Switch
                label={P.quiet}
                checked={push.prefs.quiet}
                onCheckedChange={(quiet) => void push.setPrefs({ quiet })}
              />
            </Row>
            <Note>{P.amountsLine}</Note>
          </Section>
        </>
      ) : null}
    </div>
  );
}
