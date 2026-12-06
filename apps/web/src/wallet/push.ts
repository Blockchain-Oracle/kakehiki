"use client";

import { type Network, PUSH_DEFAULT_KINDS, type PushKind } from "@kakehiki/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deviceSettings, useDeviceSettings } from "@/settings/store";

export type PushState = "unsupported" | "denied" | "off" | "on" | "other-account";

/** This device's choices, kept on its subscription so the worker writes each push for it. */
export interface PushPrefs {
  kinds: PushKind[];
  hideAmounts: boolean;
  tz: string;
  quiet: boolean;
}

export const deviceZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

/** iPhone and iPad Safari outside an installed web app: pushes need it added to the Home Screen first (iOS 16.4+). */
export function needsHomeScreen(): boolean {
  if (typeof window === "undefined") return false;
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

/** The VAPID key, base64url, as `applicationServerKey` takes it. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = `${base64url}${"=".repeat((4 - (base64url.length % 4)) % 4)}`
    .replaceAll("-", "+")
    .replaceAll("_", "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  return existing ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

/**
 * This browser's pushes for an owner's asks and alerts: whether they are on for this account, and turning them on
 * (permission, the service worker, a subscription the server keeps for the signed-in account) or off.
 */
export function usePush(account: string | null, network: Network) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useMemo(() => ["push", account, network] as const, [account, network]);
  const status = useQuery({
    queryKey: key,
    enabled: !!account,
    queryFn: async (): Promise<{ state: PushState; prefs: PushPrefs | null; endpoint: string | null }> => {
      if (!supported()) return { state: "unsupported", prefs: null, endpoint: null };
      if (Notification.permission === "denied") return { state: "denied", prefs: null, endpoint: null };
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) return { state: "off", prefs: null, endpoint: null };
      const response = await fetch(`/api/push?endpoint=${encodeURIComponent(sub.endpoint)}`, {
        cache: "no-store",
      });
      const body = (await response.json()) as {
        accounts: ({ net: string; account: string } & PushPrefs)[];
      };
      const mine = body.accounts.find((a) => a.account === account && a.net === network);
      if (mine)
        return {
          state: "on",
          prefs: { kinds: mine.kinds, hideAmounts: mine.hideAmounts, tz: mine.tz, quiet: mine.quiet },
          endpoint: sub.endpoint,
        };
      return {
        state: body.accounts.length > 0 ? "other-account" : "off",
        prefs: null,
        endpoint: sub.endpoint,
      };
    },
    staleTime: 30_000,
  });

  const turnOn = useCallback(async () => {
    if (!account || !supported()) return false;
    setPending(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted")
        throw new Error(permission === "denied" ? "Blocked in this browser's settings" : "Not allowed");
      const { publicKey } = (await (await fetch("/api/push", { cache: "no-store" })).json()) as {
        publicKey: string | null;
      };
      if (!publicKey) throw new Error("Notifications aren't set up on this server");
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(publicKey),
        }));
      const response = await fetch("/api/push", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          net: network,
          account,
          subscription: sub.toJSON(),
          prefs: {
            kinds: [...PUSH_DEFAULT_KINDS],
            hideAmounts: deviceSettings.get().hideAmounts,
            tz: deviceZone(),
          },
        }),
      });
      if (response.status === 401) throw new Error("Sign in with this wallet first");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await queryClient.invalidateQueries({ queryKey: key });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setPending(false);
    }
  }, [account, network, queryClient, key]);

  const turnOff = useCallback(async () => {
    setPending(true);
    setError(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      await queryClient.invalidateQueries({ queryKey: key });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }, [queryClient, key]);

  /** Changes this device's choices; the switch moves at once and comes back if the server refuses. */
  const setPrefs = useCallback(
    async (change: Partial<PushPrefs>) => {
      const endpoint = status.data?.endpoint;
      const prefs = status.data?.prefs;
      if (!endpoint || !prefs) return;
      setError(null);
      queryClient.setQueryData(key, { ...status.data, prefs: { ...prefs, ...change } });
      const response = await fetch("/api/push", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint, prefs: { ...change, tz: deviceZone() } }),
      }).catch(() => null);
      if (!response?.ok) {
        setError(response?.status === 401 ? "Sign in with this wallet first" : "Couldn't save that");
        await queryClient.invalidateQueries({ queryKey: key });
      }
    },
    [status.data, queryClient, key],
  );

  return {
    state: status.data?.state ?? (supported() ? "off" : "unsupported"),
    prefs: status.data?.prefs ?? null,
    pending,
    error,
    turnOn,
    turnOff,
    setPrefs,
  };
}

/**
 * Asks for permission from inside the tap itself: iPhone shows the prompt only from a person's gesture, and the
 * owner sign-in that comes next waits on the wallet, after which the gesture is gone.
 */
export function askNotificationPermission(): Promise<NotificationPermission> {
  if (!supported()) return Promise.resolve("denied");
  return Notification.requestPermission();
}

/** Hide amounts on this device carries to its pushes: the worker writes "amount hidden" when it is on. */
export function usePushAmountsSync(push: ReturnType<typeof usePush>): void {
  const { hideAmounts } = useDeviceSettings();
  const tried = useRef<boolean | null>(null);
  const current = push.prefs?.hideAmounts;
  const { setPrefs } = push;
  useEffect(() => {
    if (current === undefined || current === hideAmounts || tried.current === hideAmounts) return;
    tried.current = hideAmounts; // once per change: a refused save doesn't loop
    void setPrefs({ hideAmounts });
  }, [current, hideAmounts, setPrefs]);
}
