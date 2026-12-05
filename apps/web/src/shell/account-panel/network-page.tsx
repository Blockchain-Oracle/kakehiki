"use client";

import { condition, marketLive, NETWORK_NAMES, type Network } from "@kakehiki/core";
import { Check } from "lucide-react";
import { NETWORK } from "@/copy/web";
import { cn } from "@/kit/cn";
import { useOnline } from "@/live/online";
import { useDeviceSettings } from "@/settings/store";
import { useNetworkSwitch } from "../network-switch";
import { PageHeader } from "./page-header";

const NETWORKS: readonly { id: Network; blurb: string }[] = [
  { id: "testnet", blurb: NETWORK.testnetBlurb },
  { id: "mainnet", blurb: NETWORK.mainnetBlurb },
];

/** Testnet or Mainnet, with what each means. Choosing Mainnet asks first; the check moves once it has switched. */
export function NetworkPage() {
  const { network } = useDeviceSettings();
  const { requestSwitch } = useNetworkSwitch();
  const online = useOnline();

  return (
    <div>
      <PageHeader title={NETWORK.pageTitle} back="settings" />
      {online ? null : <p className="pb-3 text-body-3 text-neutral2">{condition("offline", network).copy}</p>}
      <div role="radiogroup" aria-label={NETWORK.current} className="flex flex-col gap-2">
        {NETWORKS.map(({ id, blurb }) => {
          const chosen = id === network;
          const closed = marketLive(id) ? null : condition("network-not-live", id).copy;
          return (
            // biome-ignore lint/a11y/useSemanticElements: a row with a title and two lines of text, not a bare input
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={chosen}
              disabled={!online && !chosen}
              onClick={() => requestSwitch(id)}
              className={cn(
                "flex w-full items-start gap-3 rounded-16 border p-4 text-left disabled:opacity-50",
                chosen ? "border-neutral1" : "border-surface3 enabled:hover:bg-surface2",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-body-2 text-neutral1">{NETWORK_NAMES[id]}</span>
                <span className="block text-body-3 text-neutral2">{blurb}</span>
                {closed ? <span className="block pt-1 text-body-4 text-warning-ink">{closed}</span> : null}
              </span>
              <Check className={cn("mt-0.5 size-5 shrink-0", chosen ? "text-neutral1" : "invisible")} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
