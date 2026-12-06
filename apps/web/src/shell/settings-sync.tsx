"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { deviceSettings } from "@/settings/store";

/**
 * Keeps this tab in step with the device's settings for as long as the page is open: a theme or amounts change made
 * in another tab applies here at once, and a network change (here or in another tab) refetches the page's data for
 * the network now shown.
 */
export function SettingsSync() {
  const router = useRouter();
  useEffect(() => {
    let network = deviceSettings.get().network;
    return deviceSettings.subscribe(() => {
      const next = deviceSettings.get().network;
      if (next === network) return;
      network = next;
      router.refresh();
    });
  }, [router]);
  return null;
}
