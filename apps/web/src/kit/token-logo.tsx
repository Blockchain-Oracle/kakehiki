import { cn } from "./cn";
import { LOGO_DATA } from "./logo-data";

/** Each token's real logo; HBAR's mark is black, so it turns white in the dark theme. WHBAR is wrapped HBAR. */
const LOGOS: Record<string, { src: string; invert: boolean }> = {
  HBAR: { src: LOGO_DATA.hbar, invert: true },
  WHBAR: { src: LOGO_DATA.hbar, invert: true },
  USDC: { src: LOGO_DATA.usdc, invert: false },
};

export function TokenLogo({ symbol, className }: { symbol: string; className?: string }) {
  const logo = LOGOS[symbol];
  if (!logo) return null;
  return (
    // biome-ignore lint/performance/noImgElement: a small static SVG; next/image adds nothing here
    <img
      src={logo.src}
      alt=""
      aria-hidden
      className={cn("shrink-0 rounded-full", logo.invert && "dark:invert", className ?? "size-4")}
    />
  );
}
