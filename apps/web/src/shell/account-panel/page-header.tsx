"use client";

import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { PANEL } from "@/copy/web";
import { IconButton } from "@/kit/icon-button";
import type { PanelPage } from "../shell-state";
import { useShell } from "../shell-state";

/** A sub-page's header: back arrow on the left, the title centred, an optional control on the right, 24 px below. */
export function PageHeader({
  title,
  back,
  right,
  onBack,
}: {
  title: string;
  back: PanelPage;
  right?: ReactNode;
  /** Runs before going back (a pairing stops waiting). */
  onBack?: () => void;
}) {
  const { setPanelPage } = useShell();
  return (
    <div className="mb-6 grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-2">
      <IconButton
        label={PANEL.back}
        size="small"
        onClick={() => {
          onBack?.();
          setPanelPage(back);
        }}
      >
        <ArrowLeft />
      </IconButton>
      <h2 className="truncate text-center text-subheading-1">{title}</h2>
      <span className="flex justify-end">{right}</span>
    </div>
  );
}
