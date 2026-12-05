/**
 * Every open tab hears when an action changes (flows/00-shared-money-flow.md: "updates every open tab"): this tab's
 * flow announces it, and each tab refreshes that account's Activity and balances.
 */
import type { Network } from "@kakehiki/core";

const CHANNEL = "kakehiki.activity";

interface ActivityMessage {
  network: Network;
  account: string;
}

const listeners = new Set<(message: ActivityMessage) => void>();
let channel: BroadcastChannel | null = null;

function open(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent<ActivityMessage>) => {
      for (const listener of listeners) listener(event.data);
    };
  }
  return channel;
}

/** Tells this tab and every other one that an account's Activity changed. */
export function announceActivity(network: Network, account: string): void {
  const message = { network, account };
  for (const listener of listeners) listener(message);
  open()?.postMessage(message);
}

export function onActivity(listener: (message: ActivityMessage) => void): () => void {
  open();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
