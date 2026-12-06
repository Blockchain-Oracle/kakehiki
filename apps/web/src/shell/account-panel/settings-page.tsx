"use client";

import { NETWORK_NAMES, VOICE, type VoiceName } from "@kakehiki/core";
import { LogOut } from "lucide-react";
import { VOICE_COPY as V } from "@/copy/voice";
import { SETTINGS, SPENDING } from "@/copy/web";
import { Segmented } from "@/kit/segmented";
import { Switch } from "@/kit/switch";
import type { ThemeChoice } from "@/settings/device";
import { deviceSettings, useDeviceSettings } from "@/settings/store";
import { useVoiceSettings, voiceSettings } from "@/voice/store";
import { useConnections } from "@/wallet/active-account";
import { disconnectAccount } from "@/wallet/connect";
import { usePush, usePushAmountsSync } from "@/wallet/push";
import { useShell } from "../shell-state";
import { PageHeader } from "./page-header";
import { LinkRow, Row, Section } from "./settings-parts";

const THEMES: readonly { value: ThemeChoice; label: string }[] = [
  { value: "light", label: SETTINGS.themes.light },
  { value: "dark", label: SETTINGS.themes.dark },
  { value: "system", label: SETTINGS.themes.system },
];

/**
 * This device's settings: theme, hidden amounts, sounds and the network; with an account connected, its notifications,
 * spending limits, API keys (Developers), its data (Export, Forget me) and Log out (the network setting stays). Voice:
 * the voice it speaks with and whether the mic starts off.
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
          <LinkRow label={SETTINGS.developers.row} onClick={() => setPanelPage("developers")} />
          <LinkRow label={SETTINGS.data.row} onClick={() => setPanelPage("data")} />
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

/** The Notifications row: whether pushes are on for this wallet here, and Hide amounts carried to them. */
function NotificationsRow() {
  const { active } = useConnections();
  const { network } = useDeviceSettings();
  const { setPanelPage } = useShell();
  const push = usePush(active?.accountId ?? null, network);
  usePushAmountsSync(push);
  return (
    <LinkRow
      label={SETTINGS.push.row}
      value={SETTINGS.push.rowValue[push.state]}
      onClick={() => setPanelPage("notifications")}
    />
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
