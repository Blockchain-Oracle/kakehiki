import type { Network } from "@kakehiki/core";
import { CLOCK_COOKIE } from "@/clock/clock";

/**
 * Settings kept on this device. Theme, hide amounts and sounds live in localStorage; the network lives in a cookie as
 * well, because the server reads it to fetch that network's markets.
 */
export type ThemeChoice = "light" | "dark" | "system";

export interface DeviceSettings {
  theme: ThemeChoice;
  /** Balances, amounts and values show as dots until shown again. */
  hideAmounts: boolean;
  /** A win plays its sound; a few other moments have one. */
  sounds: boolean;
  network: Network;
}

export const STORAGE_KEYS = {
  theme: "kakehiki-theme",
  hideAmounts: "kakehiki-hide-amounts",
  sounds: "kakehiki-sounds",
} as const;

export const NETWORK_COOKIE = "kakehiki-network";

/** Testnet until a visitor chooses: Mainnet's markets open at S09, and testnet is where nothing costs real money. */
export const DEFAULTS: DeviceSettings = {
  theme: "system",
  hideAmounts: false,
  sounds: true,
  network: "testnet",
};

export function parseNetwork(value: string | null | undefined): Network {
  return value === "mainnet" ? "mainnet" : "testnet";
}

/**
 * Runs in <head> before first paint, so nothing flashes: the `dark` class, `data-hide-amounts` and `data-network`
 * on <html>, which CSS reads (the `dark:`, `amounts-hidden:`, `testnet:` and `mainnet:` variants). It also saves the
 * browser's locale and time zone in a cookie, so the server writes times on the viewer's clock from the next request
 * (`clock/clock.ts`). A string, because it runs before React loads.
 */
export const HEAD_SCRIPT = `(()=>{try{var d=document.documentElement,s=localStorage,t=s.getItem(${JSON.stringify(
  STORAGE_KEYS.theme,
)});d.classList.toggle("dark",t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches));if(s.getItem(${JSON.stringify(
  STORAGE_KEYS.hideAmounts,
)})==="1")d.setAttribute("data-hide-amounts","");var m=document.cookie.match(/(?:^|; )${NETWORK_COOKIE}=([^;]*)/);d.setAttribute("data-network",m&&m[1]==="mainnet"?"mainnet":"testnet");var o=Intl.DateTimeFormat().resolvedOptions();document.cookie=${JSON.stringify(
  CLOCK_COOKIE,
)}+"="+encodeURIComponent(o.locale+"|"+o.timeZone)+";path=/;max-age=31536000;samesite=lax"}catch(e){}})()`;
