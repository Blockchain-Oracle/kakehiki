import { useEffect, useSyncExternalStore } from "react";

/**
 * A page-wide alert ("Not updating") says so while it's up, so cards that float over the page (the first-run tour)
 * step out of its way instead of covering it. A count, since two pages' alerts can overlap during navigation.
 */
let up = 0;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Held by an alert for as long as it's mounted. */
export function useHoldPageAlert(): void {
  useEffect(() => {
    up += 1;
    emit();
    return () => {
      up -= 1;
      emit();
    };
  }, []);
}

/** Whether any page-wide alert is up. */
export function usePageAlertUp(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => up > 0,
    () => false,
  );
}
