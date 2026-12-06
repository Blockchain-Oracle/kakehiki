"use client";

import { NETWORK_NAMES, VOICE, type VoiceName } from "@kakehiki/core";
import { ChevronRight, LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { VOICE_COPY as V } from "@/copy/voice";
import { SETTINGS, SPENDING } from "@/copy/web";
import { Segmented } from "@/kit/segmented";
import { Switch } from "@/kit/switch";
import type { ThemeChoice } from "@/settings/device";
import { deviceSettings, useDeviceSettings } from "@/settings/store";
import { useVoiceSettings, voiceSettings } from "@/voice/store";
import { useConnections } from "@/wallet/active-account";
import { disconnectAccount } from "@/wallet/connect";
import { useOwner } from "@/wallet/owner-session";
import { usePush } from "@/wallet/push";
import { useShell } from "../shell-state";
import { PageHeader } from "./page-header";

const THEMES: readonly { value: ThemeChoice; label: string }[] = [
  { value: "light", label: SETTINGS.themes.light },
  { value: "dark", label: SETTINGS.themes.dark },
  { value: "system", label: SETTINGS.themes.system },
];

/**
 * This device's settings: theme, hidden amounts, sounds and the network; with an account connected, its spending limits
 * and Log out (the network setting stays). Voice: the voice it speaks with and whether the mic starts off. Data joins
 * with S10.
 */
export function SettingsPage() {
  const settings = useDeviceSettings();
  const { setPanelPage } = useShell();
  const { active } = useConnections();

  return (
    <div>
      <PageHeader title={SETTINGS.title} back="main" />
      <Section title={SETTINGS.preferences}>
        <Row label={SETTINGS.theme}>
          <Segmented
            label={SETTINGS.theme}
            value={settings.theme}
            onValueChange={(theme) => deviceSettings.set({ theme })}
            options={THEMES}
          />
        </Row>
        <Row label={SETTINGS.hideAmounts} hint={SETTINGS.hideAmountsHint}>
          <Switch
            label={SETTINGS.hideAmounts}
            checked={settings.hideAmounts}
            onCheckedChange={(hideAmounts) => deviceSettings.set({ hideAmounts })}
          />
        </Row>
        <Row label={SETTINGS.sounds} hint={SETTINGS.soundsHint}>
          <Switch
            label={SETTINGS.sounds}
            checked={settings.sounds}
            onCheckedChange={(sounds) => deviceSettings.set({ sounds })}
          />
        </Row>
      </Section>
      <VoiceSection />
      <Section>
        <LinkRow
          label={SETTINGS.network}
          value={NETWORK_NAMES[settings.network]}
          onClick={() => setPanelPage("network")}
        />
      </Section>
      {active ? (
        <Section title={SETTINGS.account}>
          <NotificationsRow />
          <LinkRow label={SPENDING.title} onClick={() => setPanelPage("spending")} />
          <button
            type="button"
            onClick={() => {
              void disconnectAccount(active).then(() => setPanelPage("main"));
            }}
            className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-12 px-2 text-left hover:bg-surface2"
          >
            <span className="min-w-0">
              <span className="block text-body-2 text-critical">{SETTINGS.logOut}</span>
              <span className="block text-body-4 text-neutral2">{SETTINGS.logOutHint}</span>
            </span>
            <LogOut className="size-5 text-critical" />
          </button>
        </Section>
      ) : null}
    </div>
  );
}

/** Web push for this wallet's agents (asks with Approve and Decline), signed in first so only its owner subscribes. */
function NotificationsRow() {
  const { active } = useConnections();
  const { network } = useDeviceSettings();
  const owner = useOwner(active, network);
  const push = usePush(active?.accountId ?? null, network);
  const blocked = push.state === "denied" || push.state === "unsupported";
  const hint = push.error
    ? `${SETTINGS.notificationsFailed} · ${push.error}`
    : SETTINGS.notificationsHint[push.state];
  return (
    <Row label={SETTINGS.notifications} hint={hint}>
      <Switch
        label={SETTINGS.notifications}
        checked={push.state === "on"}
        disabled={blocked || push.pending || owner.pending}
        onCheckedChange={(on) => {
          if (!on) {
            void push.turnOff();
            return;
          }
          void (async () => {
            if (!owner.signedIn && !(await owner.signIn())) return;
            await push.turnOn();
          })();
        }}
      />
    </Row>
  );
}

function LinkRow({ label, value, onClick }: { label: string; value?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-12 px-2 text-left hover:bg-surface2"
    >
      <span className="text-body-2 text-neutral1">{label}</span>
      <span className="flex items-center gap-1 text-body-2 text-neutral2 [&_svg]:size-5">
        {value}
        <ChevronRight />
      </span>
    </button>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="not-last:mb-5">
      {title ? <h3 className="pb-2 text-body-3 text-neutral2">{title}</h3> : null}
      <div className="flex flex-col gap-1">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-body-2 text-neutral1">{label}</p>
        {hint ? <p className="text-body-4 text-neutral2">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Settings → Voice (S07 check 13): the voice it speaks with, and whether the mic starts off on each call. */
function VoiceSection() {
  const settings = useVoiceSettings();
  return (
    <Section title={V.settings.title}>
      <Row label={V.settings.voice}>
        <select
          aria-label={V.settings.voice}
          value={settings.voice}
          onChange={(e) => voiceSettings.set({ voice: e.target.value as VoiceName })}
          className="h-9 rounded-12 border border-surface3 bg-surface1 px-2 text-body-3 text-neutral1"
        >
          {VOICE.voices.map((name) => (
            <option key={name} value={name}>
              {V.settings.voices[name] ?? name}
            </option>
          ))}
        </select>
      </Row>
      <Row label={V.settings.startMuted} hint={V.settings.startMutedLine}>
        <Switch
          label={V.settings.startMuted}
          checked={settings.startMuted}
          onCheckedChange={(startMuted) => voiceSettings.set({ startMuted })}
        />
      </Row>
    </Section>
  );
}
