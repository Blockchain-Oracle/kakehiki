import { type ReactNode, Suspense } from "react";
import { NAV } from "@/copy/web";
import { TooltipProvider } from "@/kit/tooltip";
import { CallResults } from "@/markets/call-results";
import { VoiceRoot } from "@/voice/voice-root";
import { CommandPalette } from "./command-palette";
import { Nav } from "./nav";
import { NetworkSwitchProvider } from "./network-switch";
import { NetworkLinkNotice, OfflineNotice, ServiceNotices } from "./page-notices";
import { PanelLink } from "./panel-link";
import { Presence } from "./presence";
import { SettingsSync } from "./settings-sync";
import { ShellStateProvider } from "./shell-state";
import { Toaster } from "./toaster";

/** The frame around every page: nav, page-wide notices, the palette, toasts, and the state they share. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <ShellStateProvider>
        <NetworkSwitchProvider>
          <SettingsSync />
          <CallResults />
          {/* The first stop for the keyboard: past the nav's nine stops to the page. */}
          <a
            href="#content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-(--z-toast) focus:rounded-12 focus:bg-surface1 focus:px-4 focus:py-2 focus:text-button-3 focus:text-neutral1 focus:shadow-medium focus:outline-2 focus:outline-neutral1"
          >
            {NAV.skip}
          </a>
          <Nav />
          {/* Reads the URL's query, so it waits for the request (Cache Components). */}
          <Suspense fallback={null}>
            <NetworkLinkNotice />
            <PanelLink />
          </Suspense>
          <OfflineNotice />
          <ServiceNotices />
          <Presence />
          <div id="content" tabIndex={-1} className="outline-none">
            {children}
          </div>
          <CommandPalette />
          <VoiceRoot />
          <Toaster />
        </NetworkSwitchProvider>
      </ShellStateProvider>
    </TooltipProvider>
  );
}
