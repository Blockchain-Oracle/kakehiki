"use client";

import { PANEL } from "@/copy/web";
import { Dropdown } from "@/kit/dropdown";
import { useConnections } from "@/wallet/active-account";
import { FirstRunTour } from "../first-run-tour";
import { type PanelPage, useShell } from "../shell-state";
import { AccountPage } from "./account-page";
import { ConnectPage } from "./connect-page";
import { DataPage } from "./data-page";
import { DevelopersPage } from "./developers-page";
import { ExportPage } from "./export-page";
import { KeepWorkModal } from "./keep-work-modal";
import { NetworkPage } from "./network-page";
import { NotificationsPage } from "./notifications-page";
import { PairingPage } from "./pairing-page";
import { ReceivePage } from "./receive-page";
import { SendPage } from "./send-page";
import { SettingsPage } from "./settings-page";
import { SpendingPage } from "./spending-page";
import { TestAccountModal } from "./test-account-modal";
import { TestnetBanner } from "./testnet-banner";
import { WalletButton } from "./wallet-button";
import { WalletsPage } from "./wallets-page";

/**
 * The account panel: everything about you and this device in one place, opened from the wallet button. 368 px under
 * the nav at the right (a bottom sheet on phones), with short sub-pages that slide inside it, never a long flow. Its
 * first page is Connect until something is connected, then your account. The test-account and Keep my work modals
 * live beside it.
 */
export function AccountPanel() {
  const { panelOpen, panelPage, panelDirection, openPanel, closePanel } = useShell();
  const { active, restoring } = useConnections();

  return (
    <>
      <Dropdown
        open={panelOpen}
        onOpenChange={(open) => (open ? openPanel() : closePanel())}
        title={PANEL.title}
        popupClassName="panel"
        sideOffset={18}
        trigger={<WalletButton active={active} restoring={restoring} />}
      >
        <TestnetBanner />
        <div key={panelPage} className={`px-5 py-4 max-md:px-0 ${SLIDE[panelDirection]}`}>
          <Page page={panelPage} />
        </div>
      </Dropdown>
      <TestAccountModal />
      <FirstRunTour />
      <KeepWorkModal />
    </>
  );
}

/** A page that needs an account falls back to Connect when there is none (it disconnected meanwhile). */
function Page({ page }: { page: PanelPage }) {
  const { active } = useConnections();
  switch (page) {
    case "settings":
      return <SettingsPage />;
    case "network":
      return <NetworkPage />;
    case "pairing":
      return <PairingPage />;
    case "spending":
      return <SpendingPage account={active} />;
    case "wallets":
      return active ? <WalletsPage /> : <ConnectPage />;
    case "receive":
      return active ? <ReceivePage account={active} /> : <ConnectPage />;
    case "send":
      return active ? <SendPage account={active} /> : <ConnectPage />;
    case "export":
      return active?.source === "test" ? <ExportPage /> : <ConnectPage />;
    case "notifications":
      return active ? <NotificationsPage account={active} /> : <ConnectPage />;
    case "developers":
      return active ? <DevelopersPage account={active} /> : <ConnectPage />;
    case "data":
      return active ? <DataPage account={active} /> : <ConnectPage />;
    default:
      return active ? <AccountPage account={active} /> : <ConnectPage />;
  }
}

const SLIDE = { forward: "page-forward", back: "page-back", none: "" } as const;
