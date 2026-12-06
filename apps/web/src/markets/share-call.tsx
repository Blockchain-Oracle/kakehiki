"use client";

import type { Network } from "@kakehiki/core";
import { Copy, Download, Share2 } from "lucide-react";
import { useState } from "react";
import type { Clock } from "@/clock/clock";
import { useClock } from "@/clock/use-clock";
import { CALLS, MARKETS, SHARE } from "@/copy/web";
import { Button } from "@/kit/button";
import { Modal } from "@/kit/sheet";
import { useDeviceSettings } from "@/settings/store";
import { seriesHref } from "./model";
import type { MyPosition } from "./use-my-calls";

/**
 * Share a call (flows/trade.md "Share"): its card as an image (asset logo, side, price to beat, result, what it paid,
 * the network mark; no amounts when Hide amounts is on), with Copy image, Download, the phone's own share sheet where
 * the browser has one, and a post to X that links the series.
 */
export function ShareCall({
  net,
  position,
  onClose,
}: {
  net: Network;
  position: MyPosition | null;
  onClose: () => void;
}) {
  const clock = useClock();
  const { hideAmounts } = useDeviceSettings();
  const [said, setSaid] = useState<string | null>(null);
  const src = position
    ? `/api/market/share?net=${net}&id=${position.id}${hideAmounts ? "&hide=1" : ""}`
    : null;
  const name = position ? `kakehiki-${position.asset.toLowerCase()}-${position.id}.png` : "kakehiki.png";

  const image = async (): Promise<Blob> => {
    if (!src) throw new Error("no card");
    const response = await fetch(src);
    if (!response.ok) throw new Error(`card ${response.status}`);
    return response.blob();
  };
  const text = position ? shareText(position, clock) : "";
  const link =
    position && typeof window !== "undefined"
      ? `${window.location.origin}${seriesHref(position.asset, position.cadence)}`
      : "";
  const canShareFiles =
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [new File([], name, { type: "image/png" })] });

  return (
    <Modal
      open={position !== null}
      onOpenChange={(open) => {
        if (open) return;
        setSaid(null);
        onClose();
      }}
      title={CALLS.share}
    >
      {position && src ? (
        <div className="flex flex-col gap-4">
          {/* biome-ignore lint/performance/noImgElement: a generated PNG from our own route; next/image adds nothing */}
          <img
            src={src}
            alt={text}
            width={1200}
            height={630}
            className="aspect-[1200/630] w-full rounded-16 border border-surface3 bg-surface2"
          />
          <div className="grid grid-cols-2 gap-2">
            <Button
              emphasis="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.write([new ClipboardItem({ "image/png": image() })]);
                  setSaid(SHARE.copied);
                } catch {
                  setSaid(SHARE.copyFailed);
                }
              }}
            >
              <Copy aria-hidden />
              {SHARE.copy}
            </Button>
            <Button
              emphasis="secondary"
              onClick={async () => {
                try {
                  const url = URL.createObjectURL(await image());
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = name;
                  a.click();
                  URL.revokeObjectURL(url);
                } catch {
                  setSaid(SHARE.failed);
                }
              }}
            >
              <Download aria-hidden />
              {SHARE.download}
            </Button>
            {canShareFiles ? (
              <Button
                emphasis="secondary"
                onClick={async () => {
                  try {
                    const file = new File([await image()], name, { type: "image/png" });
                    await navigator.share({ files: [file], text, url: link });
                  } catch {
                    // Closing the share sheet throws too; nothing to say.
                  }
                }}
              >
                <Share2 aria-hidden />
                {SHARE.more}
              </Button>
            ) : null}
            <Button
              emphasis="secondary"
              className={canShareFiles ? undefined : "col-span-2"}
              onClick={() =>
                window.open(
                  `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(link)}`,
                  "_blank",
                  "noopener,noreferrer",
                )
              }
            >
              {SHARE.onX}
            </Button>
          </div>
          {said ? (
            <p role="status" className="text-center text-body-3 text-neutral2">
              {said}
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

function shareText(p: MyPosition, clock: Clock): string {
  const side = p.side === "up" ? MARKETS.up : MARKETS.down;
  const window = clock.window(p.startMs, p.endMs);
  const settled = p.round.status === "settled" && p.round.upWon !== null;
  const won = settled && p.round.upWon === (p.side === "up");
  return settled ? SHARE.text(side, p.asset, window, won) : SHARE.textOpen(side, p.asset, window);
}
