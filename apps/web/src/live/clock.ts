"use client";

import { useSyncExternalStore } from "react";

/**
 * One clock for every countdown on the page, ticking on the second boundary so "ends in 3:12" and the round switch
 * happen together everywhere. During hydration it reads as the server's `fallback` time, so the first render matches
 * the HTML; then it's the browser's.
 */
let now = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function tick(): void {
  now = Date.now();
  for (const listener of listeners) listener();
  timer = setTimeout(tick, 1000 - (now % 1000) + 5);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setTimeout(tick, 1000 - (now % 1000) + 5);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}

export function useNow(fallback: number): number {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      if (now === 0) now = Date.now();
      return now;
    },
    () => 0,
  );
  return value || fallback;
}
