import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * False on the server and in the first render in the browser, true after: a page that depends on this browser's
 * wallet or settings draws the server's view first, so the two match, then its own.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
