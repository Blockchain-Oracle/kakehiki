"use client";

import { useSyncExternalStore } from "react";
import {
  DEFAULTS,
  type DeviceSettings,
  NETWORK_COOKIE,
  parseNetwork,
  STORAGE_KEYS,
  type ThemeChoice,
} from "./device";

/**
 * The device's settings as one external store: every tab and every component reads the same snapshot, a change in
 * one tab reaches the others (storage events, plus a broadcast for the cookie, which has none), and the page's
 * <html> follows at once. The server renders with the defaults; React swaps in the stored values on hydration, and
 * what would show the difference before that (theme, testnet badge, hidden amounts) is already set by the head script.
 */
const CHANNEL = "kakehiki-settings";
const DARK_QUERY = "(prefers-color-scheme: dark)";
const YEAR_S = 365 * 24 * 60 * 60;

let snapshot: DeviceSettings | null = null;
const listeners = new Set<() => void>();
let stopWatching: (() => void) | null = null;

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match?.[1] ?? null;
}

function read(): DeviceSettings {
  try {
    const store = window.localStorage;
    const theme = store.getItem(STORAGE_KEYS.theme);
    return {
      theme: theme === "light" || theme === "dark" ? theme : "system",
      hideAmounts: store.getItem(STORAGE_KEYS.hideAmounts) === "1",
      sounds: store.getItem(STORAGE_KEYS.sounds) !== "0",
      network: parseNetwork(readCookie(NETWORK_COOKIE)),
    };
  } catch {
    // Storage blocked (a private window's settings): the defaults, still with the network the server sees.
    return { ...DEFAULTS, network: parseNetwork(readCookie(NETWORK_COOKIE)) };
  }
}

export function prefersDark(theme: ThemeChoice): boolean {
  return theme === "dark" || (theme === "system" && window.matchMedia(DARK_QUERY).matches);
}

function applyToDocument(settings: DeviceSettings): void {
  const root = document.documentElement;
  root.classList.toggle("dark", prefersDark(settings.theme));
  root.toggleAttribute("data-hide-amounts", settings.hideAmounts);
  root.setAttribute("data-network", settings.network);
}

function refresh(): void {
  snapshot = read();
  applyToDocument(snapshot);
  for (const listener of listeners) listener();
}

function watch(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || Object.values<string>(STORAGE_KEYS).includes(event.key)) refresh();
  };
  const media = window.matchMedia(DARK_QUERY);
  const channel = "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL) : null;
  window.addEventListener("storage", onStorage);
  media.addEventListener("change", refresh);
  if (channel) channel.onmessage = refresh;
  return () => {
    window.removeEventListener("storage", onStorage);
    media.removeEventListener("change", refresh);
    channel?.close();
  };
}

export const deviceSettings = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    if (!stopWatching) {
      // React may have rendered <html> afresh (a client render after a server error drops the attributes the head
      // script set), so the first listener applies them again.
      applyToDocument(deviceSettings.get());
      stopWatching = watch();
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        stopWatching?.();
        stopWatching = null;
      }
    };
  },
  get(): DeviceSettings {
    snapshot ??= read();
    return snapshot;
  },
  server(): DeviceSettings {
    return DEFAULTS;
  },
  /** Stores the change, applies it to this page and tells this browser's other tabs. */
  set(change: Partial<DeviceSettings>): void {
    try {
      const store = window.localStorage;
      if (change.theme !== undefined) store.setItem(STORAGE_KEYS.theme, change.theme);
      if (change.hideAmounts !== undefined)
        store.setItem(STORAGE_KEYS.hideAmounts, change.hideAmounts ? "1" : "0");
      if (change.sounds !== undefined) store.setItem(STORAGE_KEYS.sounds, change.sounds ? "1" : "0");
    } catch {
      // Not stored, still applied to this page below.
    }
    if (change.network !== undefined) {
      const secure = window.location.protocol === "https:" ? "; secure" : "";
      // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is async and missing in older Safari; this is one sync write
      document.cookie = `${NETWORK_COOKIE}=${change.network}; path=/; max-age=${YEAR_S}; samesite=lax${secure}`;
    }
    snapshot = { ...deviceSettings.get(), ...change };
    applyToDocument(snapshot);
    for (const listener of listeners) listener();
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel(CHANNEL);
      channel.postMessage("changed");
      channel.close();
    }
  },
};

export function useDeviceSettings(): DeviceSettings {
  return useSyncExternalStore(deviceSettings.subscribe, deviceSettings.get, deviceSettings.server);
}
