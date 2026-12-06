import { currentDeployment, NETWORK_NAMES } from "@kakehiki/core";
import { positionById } from "@kakehiki/db";
import { ImageResponse } from "next/og";
import { z } from "zod";
import { clockFor, SERVER_ZONE } from "@/clock/clock";
import { MARKETS } from "@/copy/web";
import { LOGO_DATA } from "@/kit/logo-data";
import { formatPays, formatPrice, formatUsdc } from "@/markets/format";
import { db } from "@/server/db";
import { parseNetwork } from "@/settings/device";

/** A shared card is read in any zone, so its times are UTC and say so. */
const UTC = clockFor(SERVER_ZONE);

const query = z.object({ id: z.coerce.number().int().positive(), hide: z.enum(["0", "1"]).default("0") });

const INK = "#131313";
const MUTED = "rgba(19,19,19,0.63)";
const FAINT = "rgba(19,19,19,0.08)";
const PINK = "#ff37c7";
const UP = "#0c8911";
const DOWN = "#e10f0f";
const LOGO = { BTC: LOGO_DATA.btc, ETH: LOGO_DATA.eth, HBAR: LOGO_DATA.hbar } as const;
/** The app's mark (app/icon.svg) as a data URI: the K, the two calls leaving the opening price, the dashed line. */
const MARK = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#FF37C7"/><g fill="none" stroke="#FFFFFF" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14V50" stroke-width="7"/><path d="M44 14L20 32L44 50" stroke-width="7"/><path d="M34 32H50" stroke-width="3.5" stroke-dasharray="5 6"/></g></svg>',
).toString("base64")}`;

const dollars = (p: { price: string; decimals: number }) => Number(p.price) / 10 ** p.decimals;

/**
 * A call's share card, 1200 × 630 PNG (flows/trade.md "Share"): the asset's logo, the side, the round, the price to
 * beat and the closing price with its second, the result stamp, what was called and what it paid, and the network
 * mark. `hide=1` leaves out every amount (Hide amounts) and says the multiple instead. Public chain data only.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const parsed = query.safeParse({ id: params.get("id"), hide: params.get("hide") ?? undefined });
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400 });
  const version = currentDeployment(net)?.version;
  if (!version) return Response.json({ error: "not-live" }, { status: 404 });
  const p = await positionById(db(), net, version, parsed.data.id);
  if (!p) return Response.json({ error: "not-found" }, { status: 404 });

  const hide = parsed.data.hide === "1";
  const up = p.side === "up";
  const sideColor = up ? UP : DOWN;
  const settled = p.round.status === "settled" && p.round.upWon !== null;
  const won = settled && p.round.upWon === up;
  const stamp =
    p.status === "sold"
      ? { text: "SOLD", color: MUTED }
      : p.round.status === "voided" || p.status === "refunded"
        ? { text: "REFUNDED", color: MUTED }
        : settled
          ? { text: won ? "WON" : "LOST", color: won ? UP : DOWN }
          : { text: "CALLED", color: PINK };
  const pays = formatPays(Number(p.payout) / Number(p.stake));
  const open = p.round.open ? formatPrice(dollars(p.round.open)) : "—";
  const close = p.round.close
    ? `${formatPrice(dollars(p.round.close))} at ${UTC.clock(p.round.close.observedMs - (p.round.close.observedMs % 1000), true)} UTC`
    : `Closes ${UTC.clock(p.endMs, true)} UTC`;
  const amountLine = hide
    ? `${up ? "Up" : "Down"} · pays ${pays}`
    : won
      ? `Called ${formatUsdc(p.stake)} · paid ${formatUsdc(p.paidAmount ?? p.payout)}`
      : `Called ${formatUsdc(p.stake)} · pays ${formatUsdc(p.payout)} if right`;
  const cadence = MARKETS.cadence[p.cadence];

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#ffffff",
        padding: 64,
        color: INK,
        fontSize: 32,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          {/* biome-ignore lint/performance/noImgElement: rendered to a PNG by next/og, not in a page */}
          <img src={MARK} width={56} height={56} alt="" />
          <span style={{ fontSize: 36, fontWeight: 600 }}>Kakehiki</span>
        </div>
        <span
          style={{
            display: "flex",
            padding: "8px 20px",
            borderRadius: 999,
            border: `2px dashed ${net === "testnet" ? UP : FAINT}`,
            color: net === "testnet" ? UP : MUTED,
            fontSize: 26,
          }}
        >
          {net === "testnet" ? NETWORK_NAMES.testnet : "Hedera"}
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
        {/* biome-ignore lint/performance/noImgElement: rendered to a PNG by next/og, not in a page */}
        <img src={LOGO[p.asset]} width={144} height={144} alt="" style={{ borderRadius: 999 }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <span style={{ fontSize: 72, fontWeight: 600, color: sideColor }}>{up ? "Up" : "Down"}</span>
            <span
              style={{
                display: "flex",
                padding: "6px 18px",
                borderRadius: 14,
                background: stamp.color === MUTED ? FAINT : `${stamp.color}1f`,
                color: stamp.color,
                fontSize: 30,
                fontWeight: 600,
                letterSpacing: 2,
              }}
            >
              {stamp.text}
            </span>
          </div>
          <span style={{ fontSize: 36, color: MUTED }}>
            {`${p.asset} · ${cadence} · ${UTC.window(p.startMs, p.endMs)} UTC`}
          </span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", gap: 48, fontSize: 30 }}>
          <span style={{ display: "flex", gap: 12 }}>
            <span style={{ color: MUTED }}>Price to beat</span>
            <span>{open}</span>
          </span>
          <span style={{ display: "flex", gap: 12 }}>
            <span style={{ color: MUTED }}>Closed</span>
            <span>{close}</span>
          </span>
        </div>
        <span style={{ fontSize: 40, fontWeight: 600 }}>{amountLine}</span>
        <span style={{ fontSize: 24, color: MUTED }}>
          Up or down on BTC, ETH and HBAR · priced by Supra, settled on Hedera
        </span>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      headers: { "Cache-Control": p.round.status === "open" ? "no-store" : "public, max-age=3600" },
    },
  );
}
