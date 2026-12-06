"use client";

import { PORTFOLIO } from "@/copy/web";
import { Button } from "@/kit/button";
import { useShell } from "@/shell/shell-state";

/** Nothing connected: what this page needs, and the one button that gets it (the account panel's Connect). */
export function ConnectBanner() {
  const { openPanel } = useShell();
  return (
    <div className="flex flex-col items-start gap-4 rounded-20 border border-surface3 p-6 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-subheading-1 text-neutral1">{PORTFOLIO.connectTitle}</p>
        <p className="pt-1 text-body-3 text-neutral2">{PORTFOLIO.connectBody}</p>
      </div>
      <Button variant="branded" onClick={() => openPanel()}>
        {PORTFOLIO.getStarted}
      </Button>
    </div>
  );
}
