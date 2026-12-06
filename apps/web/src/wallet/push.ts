"use client";

import type { Network } from "@kakehiki/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

export type PushState = "unsupported" | "denied" | "off" | "on" | "other-account";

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
  const key = ["push", account, network] as const;
  const status = useQuery({
    queryKey: key,
    enabled: !!account,
    queryFn: async (): Promise<PushState> => {
      if (!supported()) return "unsupported";
      if (Notification.permission === "denied") return "denied";
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (!sub) return "off";
      const response = await fetch(`/api/push?endpoint=${encodeURIComponent(sub.endpoint)}`, {
        cache: "no-store",
      });
      const body = (await response.json()) as { accounts: { net: string; account: string }[] };
      if (body.accounts.some((a) => a.account === account && a.net === network)) return "on";
      return body.accounts.length > 0 ? "other-account" : "off";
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
        body: JSON.stringify({ net: network, account, subscription: sub.toJSON() }),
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

  return { state: status.data ?? (supported() ? "off" : "unsupported"), pending, error, turnOn, turnOff };
}
