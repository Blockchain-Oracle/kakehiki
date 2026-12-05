"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Toaster as Sonner } from "sonner";
import { alerts } from "./alerts";
import { useShell } from "./shell-state";

/** How long a toast stays: 10 s, as the reference does for anything that settled. */
const TOAST_MS = 10_000;
/** The account panel's width and its margins. */
const PANEL_CLEAR = 12 + 368 + 12;

/**
 * Toasts: top right under the nav, 348 px, radius 16, one border; full width on phones. A toast's "Open" moves to
 * its page through the router, so the app never reloads to show a result.
 */
export function Toaster() {
  const router = useRouter();
  const { panelOpen } = useShell();
  useEffect(() => {
    alerts.setNavigator((href) => router.push(href));
    return () => alerts.setNavigator(null);
  }, [router]);

  return (
    <Sonner
      position="top-right"
      // While the account panel is open (368 px at the right), toasts sit beside it rather than over its header.
      offset={{ top: 88, right: panelOpen ? PANEL_CLEAR : 12 }}
      mobileOffset={{ top: 80, left: 8, right: 8 }}
      duration={TOAST_MS}
      gap={8}
      style={{ zIndex: "var(--z-toast)" } as React.CSSProperties}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-[348px] items-start gap-3 rounded-16 border border-surface3 bg-surface1 px-4 py-3 text-neutral1 shadow-medium max-sm:w-full",
          content: "flex min-w-0 flex-1 flex-col gap-0.5",
          title: "text-body-2 text-neutral1",
          description: "text-body-3 text-neutral2",
          actionButton:
            "shrink-0 self-center rounded-12 px-2 py-1 text-button-3 text-accent1-ink hover:bg-accent2",
          icon: "mt-0.5 size-5 shrink-0 [&_svg]:size-5",
          error: "[&_[data-title]]:text-critical [&_[data-icon]]:text-critical",
          success: "[&_[data-icon]]:text-success",
        },
      }}
    />
  );
}
