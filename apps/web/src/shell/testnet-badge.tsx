"use client";

import { Wrench } from "lucide-react";
import { useState } from "react";
import { NETWORK, SYSTEM } from "@/copy/web";
import { Button } from "@/kit/button";
import { Dropdown } from "@/kit/dropdown";
import { useOnline } from "@/live/online";
import { useNetworkSwitch } from "./network-switch";
import { useShell } from "./shell-state";

/**
 * The testnet mark in the nav: a green tile with a dashed edge and a wrench (the only dashed border in the app), shown
 * only on Testnet (CSS reads the
 * network from <html>, so it is right before React loads). It opens the network menu: what Testnet means, Switch to
 * Mainnet, and the panel's Network page.
 */
export function TestnetBadge() {
  const [open, setOpen] = useState(false);
  const { requestSwitch } = useNetworkSwitch();
  const { openPanel } = useShell();
  const online = useOnline();

  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      title={NETWORK.badgeLabel}
      className="w-[300px] p-4"
      trigger={
        <button
          type="button"
          aria-label={NETWORK.badgeLabel}
          className="hidden h-12 items-center rounded-full px-1 transition-[transform,background-color] duration-100 ease-fast hover:bg-surface1-hovered active:scale-[0.98] data-popup-open:bg-surface2 testnet:inline-flex md:h-10 dark:hover:bg-surface2"
        >
          <span className="flex h-7 items-center gap-1.5 rounded-8 border border-success border-dashed bg-success-secondary px-1.5 text-success-hovered dark:text-success [&_svg]:size-4">
            <Wrench />
            <span className="hidden text-button-4 lg:inline">{NETWORK.badge}</span>
          </span>
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-12 bg-success-secondary text-success [&_svg]:size-5">
            <Wrench />
          </span>
          <div>
            <p className="text-subheading-2 text-neutral1">{NETWORK.badgeLabel}</p>
            <p className="text-body-3 text-neutral2">{NETWORK.badgeBody}</p>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Button
            fill
            size="small"
            emphasis="secondary"
            disabled={!online}
            onClick={() => {
              setOpen(false);
              requestSwitch("mainnet");
            }}
          >
            {online ? NETWORK.switchTo("Mainnet") : SYSTEM.offlineAction(NETWORK.switchTo("Mainnet"))}
          </Button>
          <Button
            fill
            size="small"
            emphasis="text"
            onClick={() => {
              setOpen(false);
              openPanel("network");
            }}
          >
            {NETWORK.settings}
          </Button>
        </div>
      </div>
    </Dropdown>
  );
}
