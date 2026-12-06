"use client";

import { useEffect } from "react";

/**
 * A link that lands on part of a page (a push's `?ask=`, a voice answer's `#series-history`): the content draws on the
 * client, so the browser's own hash jump finds nothing. Polls for the element once the page is ready and scrolls it
 * into view; `targetId` wins over the URL's hash.
 */
export function useArrivalTarget(targetId: string | null, ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    const id = targetId ?? (window.location.hash ? decodeURIComponent(window.location.hash.slice(1)) : null);
    if (!id) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const element = document.getElementById(id);
      if (element || tries > 20) window.clearInterval(timer);
      element?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 200);
    return () => window.clearInterval(timer);
  }, [targetId, ready]);
}

/**
 * A link's `?tab=` opens that tab once the page has hydrated (read after mount, so the server's first render and the
 * browser's agree), then the section scrolls into view from the URL's hash.
 */
export function useTabFromUrl<T extends string>(tabs: readonly T[], setTab: (tab: T) => void): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once, on arrival
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tabs.includes(tab as T)) setTab(tab as T);
  }, []);
  useArrivalTarget(null, true);
}
