import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { OG, SITE } from "./site";

/*
 * Link previews in the app's dark look (apps/web/src/og/frame.tsx): #131313, the pink mark, Inter, a soft pink
 * glow. Drawn once at build; the fonts are read from disk so the Docker build needs no network for them.
 */

const C = { bg: "#131313", ink: "#ffffff", ink2: "rgba(255,255,255,0.65)", accent: "#ff37c7" };

const MARK = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#FF37C7"/><g fill="none" stroke="#FFFFFF" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14V50" stroke-width="7"/><path d="M44 14L20 32L44 50" stroke-width="7"/><path d="M34 32H50" stroke-width="3.5" stroke-dasharray="5 6"/></g></svg>',
).toString("base64")}`;

const fontsOnce = Promise.all(
  ([400, 500] as const).map(async (weight) => ({
    name: "Inter",
    data: await readFile(join(process.cwd(), `assets/fonts/Inter-${weight}.ttf`)),
    weight,
    style: "normal" as const,
  })),
);

/** A preview card: the section, the title, a line of description. */
export async function ogImage({
  kicker,
  title,
  description,
}: {
  kicker: string;
  title: string;
  description?: string;
}) {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background: C.bg,
        backgroundImage: `radial-gradient(circle at 92% 8%, ${C.accent}40 0%, transparent 38%)`,
        color: C.ink,
        fontFamily: "Inter",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        {/* biome-ignore lint/performance/noImgElement: satori draws plain img */}
        <img src={MARK} width={44} height={44} alt="" />
        <span style={{ fontSize: 32, fontWeight: 500, letterSpacing: -0.4 }}>{SITE.name}</span>
        <span style={{ width: 2, height: 28, background: "rgba(255,255,255,0.16)", margin: "0 6px" }} />
        <span style={{ fontSize: 24, color: C.ink2 }}>{kicker}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 960 }}>
        <span
          style={{
            fontSize: title.length > 40 ? 64 : 80,
            lineHeight: 1.05,
            letterSpacing: -1.8,
            fontWeight: 400,
          }}
        >
          {title}
        </span>
        {description ? (
          <span style={{ fontSize: 28, lineHeight: 1.35, color: C.ink2 }}>{description}</span>
        ) : null}
      </div>
      <div style={{ display: "flex", alignItems: "center", fontSize: 22, color: C.ink2 }}>
        <span>{SITE.motto}</span>
        <span style={{ marginLeft: "auto" }}>Kakehiki docs · Hedera</span>
      </div>
    </div>,
    { ...OG, fonts: await fontsOnce },
  );
}
