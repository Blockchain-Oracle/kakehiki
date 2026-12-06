import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactElement, ReactNode } from "react";
import { BRAND } from "@/copy/brand";
import { LOGO_DATA } from "@/kit/logo-data";

/**
 * Share cards (S10 row 5): 1200 × 630 PNGs drawn per request from live data, in the app's dark look. The fonts are
 * the TTF bytes in `assets/og` (satori reads TTF/OTF/WOFF, not the page's `next/font` woff2), read relative to the
 * server's working directory: `apps/web` in dev, and the standalone server's own folder in the image.
 */
export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_TYPE = "image/png";

/** The dark theme's tokens (`globals.css` `.dark`): satori takes plain values, not CSS variables. */
export const C = {
  bg: "#131313",
  surface2: "#1f1f1f",
  line: "rgba(255,255,255,0.12)",
  ink: "#ffffff",
  ink2: "rgba(255,255,255,0.65)",
  accent: "#ff37c7",
  up: "#21c95e",
  upSoft: "rgba(33,201,94,0.12)",
  down: "#ff593c",
  downSoft: "rgba(255,89,60,0.12)",
} as const;

let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 500 | 600; style: "normal" }[]> | null = null;
function loadFonts() {
  fonts ??= Promise.all(
    ([400, 500, 600] as const).map(async (weight) => ({
      name: "Inter",
      data: await readFile(join(process.cwd(), `assets/og/Inter-${weight}.ttf`)),
      weight,
      style: "normal" as const,
    })),
  ).catch((error: unknown) => {
    fonts = null;
    throw error;
  });
  return fonts;
}

/** The logo (`app/icon.svg`): a round in one glyph, pink tile, white strokes. */
const MARK = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#FF37C7"/><g fill="none" stroke="#FFFFFF" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14V50" stroke-width="7"/><path d="M44 14L20 32L44 50" stroke-width="7"/><path d="M34 32H50" stroke-width="3.5" stroke-dasharray="5 6"/></g></svg>',
).toString("base64")}`;

export const ASSET_LOGO: Record<string, string> = {
  BTC: LOGO_DATA.btc,
  ETH: LOGO_DATA.eth,
  HBAR: LOGO_DATA.hbar,
};

/** Fresh enough to show the live round, cheap enough for a link pasted into a busy group. */
const CACHE = "public, max-age=60, s-maxage=60, stale-while-revalidate=300";

/** A data read for a card, given up after `ms` (the pool has no query timeout of its own): null means "draw the fallback". */
export async function within<T>(ms: number, read: () => Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([read().catch(() => null), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Every card's frame: the logo and name, the network badge, then the card's own body. */
export function Frame({
  children,
  badge = "Live on Hedera Testnet",
}: {
  children: ReactNode;
  badge?: string;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: C.bg,
        color: C.ink,
        fontFamily: "Inter",
        padding: "52px 64px 56px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {/* biome-ignore lint/performance/noImgElement: satori draws plain img */}
          <img src={MARK} width={52} height={52} alt="" />
          <span style={{ fontSize: 34, fontWeight: 600, letterSpacing: -0.5 }}>{BRAND.name}</span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "10px 20px",
            borderRadius: 999,
            border: `2px solid ${C.line}`,
            fontSize: 24,
            fontWeight: 500,
            color: C.ink2,
          }}
        >
          <div style={{ width: 12, height: 12, borderRadius: 999, background: C.up }} />
          {badge}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, marginTop: 40 }}>{children}</div>
    </div>
  );
}

/** The card as a PNG response; any drawing error falls back to the branded card so a share never shows a blank. */
export async function render(card: ReactElement): Promise<Response> {
  // Without our fonts the card still draws, in next/og's own default face.
  const font = await loadFonts().catch(() => undefined);
  const draw = (node: ReactElement) =>
    new ImageResponse(node, { ...OG_SIZE, fonts: font, headers: { "Cache-Control": CACHE } });
  try {
    const response = draw(card);
    // ImageResponse draws lazily as the body streams: read it here so a drawing error is caught, not sent.
    const body = await response.arrayBuffer();
    return new Response(body, { headers: { "Content-Type": OG_TYPE, "Cache-Control": CACHE } });
  } catch (error) {
    console.error("share card", error);
    return draw(<BrandCard />);
  }
}

/** The landing's card, and every card's fallback: the headline and how it works, no live data needed. */
export function BrandCard({ footer }: { footer?: ReactNode }) {
  return (
    <Frame>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 28 }}>
        <div style={{ display: "flex", fontSize: 68, fontWeight: 600, lineHeight: 1.08, letterSpacing: -2 }}>
          {BRAND.headline}
        </div>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 400, lineHeight: 1.35, color: C.ink2 }}>
          {BRAND.subheadline}
        </div>
      </div>
      {footer ?? null}
    </Frame>
  );
}
