"use client";

import { useSyncExternalStore } from "react";

/**
 * What the data layer knows about the service as a whole, for the lines under the nav: markets paused for an update
 * (the contracts' own paused flag, read per network) and our API asking us to slow down (a 429 with Retry-After). The
 * store counts the wait down itself, once a second, so nothing reads the clock while rendering.
 */
export interface PageStatus {
  maintenance: boolean;
  /** Seconds until requests may resume; 0 when not limited. */
  retryIn: number;
}

const IDLE: PageStatus = { maintenance: false, retryIn: 0 };
const SECOND_MS = 1000;

let status: PageStatus = IDLE;
let ticker: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function publish(next: PageStatus): void {
  status = next;
  for (const listener of listeners) listener();
}

function tick(): void {
  const retryIn = Math.max(0, status.retryIn - 1);
  if (retryIn === 0 && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
  publish({ ...status, retryIn });
}

export const pageStatus = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: (): PageStatus => status,
  server: (): PageStatus => IDLE,
  /** From the contracts' paused flag on the network being shown. */
  setMaintenance(on: boolean): void {
    if (status.maintenance !== on) publish({ ...status, maintenance: on });
  },
  /** From a 429's Retry-After, in seconds; a later, longer limit replaces a shorter one. */
  rateLimited(seconds: number): void {
    const retryIn = Math.max(status.retryIn, Math.ceil(seconds));
    if (retryIn <= 0) return;
    publish({ ...status, retryIn });
    ticker ??= setInterval(tick, SECOND_MS);
  },
};

export function usePageStatus(): PageStatus {
  return useSyncExternalStore(pageStatus.subscribe, pageStatus.get, pageStatus.server);
}
