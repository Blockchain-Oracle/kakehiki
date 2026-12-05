"use client";

import { createContext, type ReactNode, useContext, useSyncExternalStore } from "react";
import { type Clock, type ClockZone, clockOfKey, SERVER_ZONE, zoneKey } from "./clock";

/** The zone the server drew this part of the page in. */
const ServerZone = createContext(zoneKey(SERVER_ZONE));

/** Wraps a page the server drew for one visitor: the zone it used, read from their cookie (null before they have one). */
export function ClockZoneProvider({ zone, children }: { zone: ClockZone | null; children: ReactNode }) {
  return <ServerZone value={zoneKey(zone ?? SERVER_ZONE)}>{children}</ServerZone>;
}

let browserKey: string | null = null;
function readBrowserKey(): string {
  if (browserKey) return browserKey;
  const options = new Intl.DateTimeFormat().resolvedOptions();
  browserKey = zoneKey({ locale: options.locale, timeZone: options.timeZone });
  return browserKey;
}
const neverChanges = () => () => {};

/**
 * The viewer's clock. While the page hydrates it is the server's, so the first draw matches the HTML word for word;
 * straight after, it is the browser's own (the same one, once the cookie is saved, so nothing moves).
 */
export function useClock(): Clock {
  const server = useContext(ServerZone);
  return clockOfKey(useSyncExternalStore(neverChanges, readBrowserKey, () => server));
}
