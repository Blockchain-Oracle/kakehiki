"use client";

import { Settings } from "lucide-react";
import { PANEL } from "@/copy/web";
import { IconButton } from "@/kit/icon-button";
import { useShell } from "../shell-state";

/** The panel's first page. Before anyone connects: the way in, with Settings a tap away. */
export function MainPage() {
  const { setPanelPage } = useShell();
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-subheading-1">{PANEL.getStarted}</h2>
      <IconButton label={PANEL.settings} size="small" onClick={() => setPanelPage("settings")}>
        <Settings />
      </IconButton>
    </div>
  );
}
