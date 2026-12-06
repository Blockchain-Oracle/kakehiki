import type { Asset } from "@kakehiki/core";
import { cn } from "@/kit/cn";
import { LOGO_DATA } from "@/kit/logo-data";

/** Each market's real logo; HBAR's mark is black, so it turns white in the dark theme. */
const SRC: Record<Asset, string> = { BTC: "/logos/btc.svg", ETH: "/logos/eth.svg", HBAR: LOGO_DATA.hbar };

export function AssetLogo({ asset, className }: { asset: Asset; className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: a small static SVG; next/image adds nothing here
    <img
      src={SRC[asset]}
      alt=""
      aria-hidden
      className={cn("shrink-0 rounded-full", asset === "HBAR" && "dark:invert", className ?? "size-7")}
    />
  );
}
