"use client";

import { NETWORK_NAMES } from "@kakehiki/core";
import { Bell } from "lucide-react";
import { createElement, type ReactNode, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { BELL } from "@/copy/web";
import { deviceSettings } from "@/settings/store";

/**
 * The bell's alerts, one store for the whole app. Anything that should reach a person (a result, an agent's ask, a
 * guardian warning) calls `notify()`: it lands in the bell, kept in this browser, and shows as a toast unless alerts
 * are paused. Critical alerts (a position near liquidation) ignore the pause (capability matrix: risk alert). On
 * Testnet every title starts "Testnet ·" (modes.md), so a toast never leaves doubt about which money it means.
 */
export interface Alert {
  id: string;
  at: number;
  title: string;
  body?: string;
  /** Where it opens: the round, the agent's ask, the position. */
  href?: string;
  critical?: boolean;
  read: boolean;
}

interface AlertsState {
  alerts: readonly Alert[];
  /** Epoch ms until which toasts stay quiet; 0 when not paused (the store resets it when the pause ends). */
  pausedUntil: number;
}

const STORAGE_KEY = "kakehiki-alerts";
const PAUSE_KEY = "kakehiki-alerts-paused-until";
const KEEP = 50;
export const PAUSE_MS = 15 * 60 * 1000;
const EMPTY: AlertsState = { alerts: [], pausedUntil: 0 };

let state: AlertsState | null = null;
const listeners = new Set<() => void>();
/** Set by the toaster, so a toast's "Open" can move to its page without a full reload. */
let navigate: ((href: string) => void) | null = null;

function load(): AlertsState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const alerts = raw ? (JSON.parse(raw) as Alert[]) : [];
    const pausedUntil = Number(window.localStorage.getItem(PAUSE_KEY) ?? 0);
    return {
      alerts: Array.isArray(alerts) ? alerts : [],
      pausedUntil: pausedUntil > Date.now() ? pausedUntil : 0,
    };
  } catch {
    return EMPTY;
  }
}

/** Ends a pause on time, so every view of the bell sees it lift without checking the clock while rendering. */
let pauseTimer: number | undefined;
function schedulePauseEnd(until: number): void {
  window.clearTimeout(pauseTimer);
  if (until > 0)
    pauseTimer = window.setTimeout(() => save({ ...current(), pausedUntil: 0 }), until - Date.now());
}

function save(next: AlertsState): void {
  if (next.pausedUntil !== state?.pausedUntil) schedulePauseEnd(next.pausedUntil);
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next.alerts));
    window.localStorage.setItem(PAUSE_KEY, String(next.pausedUntil));
  } catch {
    // Kept for this page only.
  }
  for (const listener of listeners) listener();
}

function current(): AlertsState {
  if (!state) {
    state = load();
    schedulePauseEnd(state.pausedUntil);
  }
  return state;
}

export const alerts = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === PAUSE_KEY) {
        state = load();
        schedulePauseEnd(state.pausedUntil);
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
  get: current,
  server: (): AlertsState => EMPTY,
  markAllRead(): void {
    save({ ...current(), alerts: current().alerts.map((alert) => ({ ...alert, read: true })) });
  },
  markRead(id: string): void {
    save({
      ...current(),
      alerts: current().alerts.map((alert) => (alert.id === id ? { ...alert, read: true } : alert)),
    });
  },
  pause(): void {
    save({ ...current(), pausedUntil: Date.now() + PAUSE_MS });
  },
  resume(): void {
    save({ ...current(), pausedUntil: 0 });
  },
  setNavigator(next: ((href: string) => void) | null): void {
    navigate = next;
  },
};

/**
 * Sends an alert to the bell, and as a toast unless paused (critical ones always show). The toast carries the thing's
 * own logo when the caller has one (an asset's, an agent's face), the bell otherwise.
 */
export function notify({
  icon,
  external,
  action,
  onClose,
  ...input
}: {
  title: string;
  body?: string;
  href?: string;
  /** A page elsewhere the toast's action opens in a new tab (the transaction on HashScan). */
  external?: { label: string; url: string };
  /** An action that opens something in place (a card, the panel) rather than a page; the bell keeps the alert alone. */
  action?: { label: string; run: () => void };
  /** Called once the toast leaves without its action: closed or timed out. */
  onClose?: () => void;
  critical?: boolean;
  icon?: ReactNode;
}): Alert {
  const network = deviceSettings.get().network;
  const title = network === "testnet" ? `${NETWORK_NAMES.testnet} · ${input.title}` : input.title;
  const alert: Alert = { ...input, title, id: crypto.randomUUID(), at: Date.now(), read: false };
  const now = current();
  save({ ...now, alerts: [alert, ...now.alerts].slice(0, KEEP) });

  if (input.critical || now.pausedUntil === 0) {
    const show = input.critical ? toast.error : toast;
    show(title, {
      description: input.body,
      icon: input.critical ? undefined : (icon ?? createElement(Bell)),
      onDismiss: onClose,
      onAutoClose: onClose,
      action: action
        ? {
            label: action.label,
            onClick: () => {
              alerts.markRead(alert.id);
              action.run();
            },
          }
        : input.href
          ? {
              label: BELL.open,
              onClick: () => {
                alerts.markRead(alert.id);
                if (input.href) navigate?.(input.href);
              },
            }
          : external
            ? {
                label: external.label,
                onClick: () => {
                  alerts.markRead(alert.id);
                  window.open(external.url, "_blank", "noopener");
                },
              }
            : undefined,
    });
  }
  return alert;
}

export function useAlerts(): AlertsState {
  return useSyncExternalStore(alerts.subscribe, alerts.get, alerts.server);
}
