"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { cn } from "@/kit/cn";
import { VoiceOrbButton } from "@/voice/voice-root";
import { AccountPanel } from "./account-panel/account-panel";
import { Bell } from "./bell";
import { NavTabs } from "./nav-tabs";
import { ProductMenu } from "./product-menu";
import { SearchButton, SearchPill } from "./search-entry";
import { TestnetBadge } from "./testnet-badge";

/** The landing's own path: it draws its own nav. */
export const LANDING_PATH = "/welcome";

/**
 * The nav: 72 px and sticky, transparent at the top of the page and `surface1` with a 1 px edge once scrolled.
 * Logo menu and tabs on the left, search in the centre from 1280 px, then the testnet mark, the voice orb, the
 * bell and the wallet button. Under 640 px the tabs fold into the logo menu.
 */
export function Nav() {
  const scrolled = useScrolled();
  // The landing has its own frame (its nav and footer); the app's nav would only repeat it.
  if (usePathname() === LANDING_PATH) return null;
  return (
    <header
      className={cn(
        "sticky top-0 z-(--z-fixed) border-b transition-[background-color,border-color] duration-100",
        scrolled ? "border-surface3 bg-surface1" : "border-transparent bg-transparent",
      )}
    >
      <div className="flex h-(--nav-height) items-center justify-between gap-3 px-3 min-[90rem]:grid min-[90rem]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        {/* On phones the logo and its menu never give way; at 390 px the right side fits with no gaps between its icons. */}
        <div className="flex min-w-0 items-center gap-2 max-md:shrink-0">
          <ProductMenu />
          <NavTabs />
        </div>
        <SearchPill />
        <div className="flex min-w-0 items-center justify-end gap-0 sm:gap-0.5 md:gap-1">
          <SearchButton />
          <TestnetBadge />
          <VoiceOrbButton />
          <Bell />
          <div className="min-w-0 pl-1 md:pl-2">
            <AccountPanel />
          </div>
        </div>
      </div>
    </header>
  );
}

function useScrolled(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener("scroll", onChange, { passive: true });
      return () => window.removeEventListener("scroll", onChange);
    },
    () => window.scrollY > 0,
    () => false,
  );
}
