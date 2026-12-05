import { type ReactNode, Suspense } from "react";
import { TooltipProvider } from "@/kit/tooltip";
import { CommandPalette } from "./command-palette";
import { Nav } from "./nav";
import { NetworkSwitchProvider } from "./network-switch";
import { NetworkLinkNotice, OfflineNotice } from "./page-notices";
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
          <Nav />
          {/* Reads the URL's query, so it waits for the request (Cache Components). */}
          <Suspense fallback={null}>
            <NetworkLinkNotice />
          </Suspense>
          <OfflineNotice />
          {children}
          <CommandPalette />
          <Toaster />
        </NetworkSwitchProvider>
      </ShellStateProvider>
    </TooltipProvider>
  );
}
