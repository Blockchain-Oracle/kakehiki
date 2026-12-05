"use client";

import { NETWORK_NAMES } from "@kakehiki/core";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { SETTINGS } from "@/copy/web";
import { Segmented } from "@/kit/segmented";
import { Switch } from "@/kit/switch";
import type { ThemeChoice } from "@/settings/device";
import { deviceSettings, useDeviceSettings } from "@/settings/store";
import { useShell } from "../shell-state";
import { PageHeader } from "./page-header";

const THEMES: readonly { value: ThemeChoice; label: string }[] = [
  { value: "light", label: SETTINGS.themes.light },
  { value: "dark", label: SETTINGS.themes.dark },
  { value: "system", label: SETTINGS.themes.system },
];

/**
 * This device's settings: theme, hidden amounts, sounds and the network. Notifications, Voice, Spending limits, Data
 * and Log out join as their features land (push and voice in S07–S08, limits with Connect, data with S10).
 */
export function SettingsPage() {
  const settings = useDeviceSettings();
  const { setPanelPage } = useShell();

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
      <Section title={SETTINGS.network}>
        <button
          type="button"
          onClick={() => setPanelPage("network")}
          className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-12 px-2 text-left hover:bg-surface2"
        >
          <span className="text-body-2 text-neutral1">{SETTINGS.network}</span>
          <span className="flex items-center gap-1 text-body-2 text-neutral2 [&_svg]:size-5">
            {NETWORK_NAMES[settings.network]}
            <ChevronRight />
          </span>
        </button>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="not-last:mb-5">
      <h3 className="pb-2 text-body-3 text-neutral2">{title}</h3>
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
