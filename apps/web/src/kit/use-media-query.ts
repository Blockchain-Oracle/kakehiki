"use client";

import { useSyncExternalStore } from "react";

/** Phones: menus, panels and modals become bottom sheets below 640 px (the look's `md`). */
export const PHONE_QUERY = "(max-width: 639.98px)";

/**
 * Whether a media query matches, kept current. The server and the first client render assume it doesn't (the
 * desktop layout); CSS handles anything visible before that, so this only picks behaviour, such as sheet or dropdown.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The person asked for less motion: scrolls jump, and nothing moves on a timer by itself. */
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

export const prefersReducedMotion = (): boolean => window.matchMedia(REDUCED_MOTION_QUERY).matches;

/** How a scroll the page makes by itself moves: smoothly, or at once for someone who asked for less motion. */
export const motionBehavior = (): ScrollBehavior => (prefersReducedMotion() ? "auto" : "smooth");

export function useIsPhone(): boolean {
  return useMediaQuery(PHONE_QUERY);
}
