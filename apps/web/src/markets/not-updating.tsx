"use client";

import { RefreshCw } from "lucide-react";
import { MARKETS } from "@/copy/web";
import { Button } from "@/kit/button";
import { useHoldPageAlert } from "@/kit/page-alert";
import { liveStream } from "@/live/stream";

/**
 * The page's live prices have stopped: how long since the stream last said anything, and Retry (try now instead of
 * waiting out the backoff). Markets and a series page show the same one; while it's up, the tour steps aside.
 */
export function NotUpdating({ age }: { age: string }) {
  useHoldPageAlert();
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-16 bg-warning-secondary px-4 py-3"
    >
      <p className="text-body-3 text-warning-ink">{MARKETS.notUpdating(age)}</p>
      <Button variant="warning" emphasis="tertiary" size="xsmall" onClick={() => liveStream().retry()}>
        <RefreshCw aria-hidden />
        {MARKETS.retry}
      </Button>
    </div>
  );
}
