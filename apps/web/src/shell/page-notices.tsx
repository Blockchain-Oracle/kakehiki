"use client";

import { condition, type Network } from "@kakehiki/core";
import { Clock, Globe, Pause, WifiOff } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useSyncExternalStore } from "react";
import { Button } from "@/kit/button";
import { usePageStatus } from "@/live/page-status";
import { useDeviceSettings } from "@/settings/store";
import { useNetworkSwitch } from "./network-switch";

/**
 * Lines under the nav about the page as a whole, worded by the availability graph: you're offline (prices paused,
 * actions read "Offline"), markets are paused for an update, our API asked us to slow down, or the link you opened is
 * for the other network. The data layer tells the page-status store about the middle two.
 */
export function OfflineNotice() {
  const online = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("online", onChange);
      window.addEventListener("offline", onChange);
      return () => {
        window.removeEventListener("online", onChange);
        window.removeEventListener("offline", onChange);
      };
    },
    () => navigator.onLine,
    () => true,
  );
  const { network } = useDeviceSettings();
  if (online) return null;
  return <Notice icon={<WifiOff />} tone="warning" text={condition("offline", network).copy} />;
}

/** Markets paused for an update (the contracts' paused flag), and a rate limit counting down to zero. */
export function ServiceNotices() {
  const { maintenance, retryIn } = usePageStatus();
  const { network } = useDeviceSettings();
  return (
    <>
      {maintenance ? (
        <Notice icon={<Pause />} tone="neutral" text={condition("maintenance", network).copy} />
      ) : null}
      {retryIn > 0 ? (
        <Notice
          icon={<Clock />}
          tone="warning"
          text={condition("rate-limited", network, { s: retryIn }).copy}
        />
      ) : null}
    </>
  );
}

/** A shared link carries `?network=`; when it isn't the network you're on, say so and offer the switch. */
export function NetworkLinkNotice() {
  const params = useSearchParams();
  const { network } = useDeviceSettings();
  const { requestSwitch } = useNetworkSwitch();
  const linked = params.get("network");
  if ((linked !== "testnet" && linked !== "mainnet") || linked === network) return null;
  const notice = condition("link-other-network", network);
  return (
    <Notice
      icon={<Globe />}
      tone="neutral"
      text={notice.copy}
      action={
        notice.fixCopy ? (
          <Button size="xsmall" emphasis="secondary" onClick={() => requestSwitch(linked as Network)}>
            {notice.fixCopy}
          </Button>
        ) : null
      }
    />
  );
}

function Notice({
  icon,
  text,
  tone,
  action,
}: {
  icon: ReactNode;
  text: string;
  tone: "warning" | "neutral";
  action?: ReactNode;
}) {
  return (
    <div
      role="status"
      className={
        tone === "warning"
          ? "border-surface3 border-b bg-warning-secondary text-warning"
          : "border-surface3 border-b bg-surface2 text-neutral1"
      }
    >
      <div className="mx-auto flex min-h-11 max-w-[1200px] items-center gap-2 px-4 py-2 text-body-3 [&_svg]:size-4 [&_svg]:shrink-0">
        {icon}
        <span className="flex-1">{text}</span>
        {action}
      </div>
    </div>
  );
}
