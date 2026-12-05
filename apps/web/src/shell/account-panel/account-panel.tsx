"use client";

import { NAV, PANEL } from "@/copy/web";
import { Button } from "@/kit/button";
import { Dropdown } from "@/kit/dropdown";
import { useShell } from "../shell-state";
import { MainPage } from "./main-page";
import { NetworkPage } from "./network-page";
import { SettingsPage } from "./settings-page";
import { TestnetBanner } from "./testnet-banner";

/**
 * The account panel: everything about you and this device in one place, opened from the wallet button. 368 px under
 * the nav at the right (a bottom sheet on phones), with short sub-pages that slide inside it, never a long flow.
 */
export function AccountPanel() {
  const { panelOpen, panelPage, panelDirection, openPanel, closePanel } = useShell();

  return (
    <Dropdown
      open={panelOpen}
      onOpenChange={(open) => (open ? openPanel() : closePanel())}
      title={PANEL.title}
      popupClassName="panel"
      sideOffset={18}
      trigger={
        <Button variant="branded" size="small">
          {NAV.getStarted}
        </Button>
      }
    >
      <TestnetBanner />
      <div key={panelPage} className={`px-5 py-4 max-md:px-0 ${SLIDE[panelDirection]}`}>
        {panelPage === "main" ? <MainPage /> : null}
        {panelPage === "settings" ? <SettingsPage /> : null}
        {panelPage === "network" ? <NetworkPage /> : null}
      </div>
    </Dropdown>
  );
}

const SLIDE = { forward: "page-forward", back: "page-back", none: "" } as const;
