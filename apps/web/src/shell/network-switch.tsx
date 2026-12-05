"use client";

import { condition, marketLive, NETWORK_NAMES, type Network } from "@kakehiki/core";
import { Globe, Wrench } from "lucide-react";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { toast } from "sonner";
import { NETWORK } from "@/copy/web";
import { Button } from "@/kit/button";
import { Modal } from "@/kit/sheet";
import { useIsPhone } from "@/kit/use-media-query";
import { deviceSettings } from "@/settings/store";
import { useShell } from "./shell-state";

/**
 * Switching network, from Settings, the testnet badge or the palette. Going to Mainnet asks first, since its money
 * is real; going back to Testnet doesn't. A switch cancels drafts (nothing was sent) and leaves anything already sent
 * to finish on its own network; `SettingsSync` refetches the page's data for the new one.
 */
const draftCancellers = new Set<() => boolean>();

/** A screen holding an unsent draft registers here; on a switch it cancels it and says whether there was one. */
export function registerDraftCanceller(cancel: () => boolean): () => void {
  draftCancellers.add(cancel);
  return () => draftCancellers.delete(cancel);
}

interface NetworkSwitch {
  /** Switches, asking first when the target is Mainnet. */
  requestSwitch: (to: Network) => void;
}

const SwitchContext = createContext<NetworkSwitch | null>(null);

export function NetworkSwitchProvider({ children }: { children: ReactNode }) {
  const [confirming, setConfirming] = useState(false);
  const phone = useIsPhone();
  const { closePanel } = useShell();

  const switchTo = useCallback((to: Network) => {
    if (deviceSettings.get().network === to) return;
    let cancelled = 0;
    for (const cancel of draftCancellers) if (cancel()) cancelled += 1;
    deviceSettings.set({ network: to });
    // The network's own mark: the testnet wrench, or the globe for Mainnet.
    toast(
      cancelled > 0 ? NETWORK.switchedCancelled(NETWORK_NAMES[to]) : NETWORK.switched(NETWORK_NAMES[to]),
      {
        icon: to === "testnet" ? <Wrench className="text-success" /> : <Globe />,
      },
    );
  }, []);

  const requestSwitch = useCallback(
    (to: Network) => {
      if (deviceSettings.get().network === to) return;
      if (to !== "mainnet") return switchTo(to);
      // On a phone the panel is a sheet too: close it rather than stack a second sheet on it.
      if (phone) closePanel();
      setConfirming(true);
    },
    [switchTo, phone, closePanel],
  );

  const value = useMemo(() => ({ requestSwitch }), [requestSwitch]);
  return (
    <SwitchContext.Provider value={value}>
      {children}
      <Modal
        open={confirming}
        onOpenChange={setConfirming}
        title={NETWORK.confirmTitle}
        description={
          marketLive("mainnet")
            ? NETWORK.confirmBody
            : `${NETWORK.confirmBody} ${condition("network-not-live", "mainnet").copy}.`
        }
      >
        <div className="flex flex-col gap-2">
          <Button
            fill
            size="large"
            onClick={() => {
              setConfirming(false);
              switchTo("mainnet");
            }}
          >
            {NETWORK.confirm}
          </Button>
          <Button fill size="large" emphasis="secondary" onClick={() => setConfirming(false)}>
            {NETWORK.stay}
          </Button>
        </div>
      </Modal>
    </SwitchContext.Provider>
  );
}

export function useNetworkSwitch(): NetworkSwitch {
  const value = useContext(SwitchContext);
  if (!value) throw new Error("useNetworkSwitch outside NetworkSwitchProvider");
  return value;
}
