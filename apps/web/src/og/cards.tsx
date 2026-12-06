import { agentFaceSvg } from "@kakehiki/core/faces";
import { decisionTitle, pct } from "@/agents/format";
import { AGENTS, DECISION, HOME, KIND } from "@/copy/agents";
import { MARKETS, SERIES } from "@/copy/web";
import { formatCents, formatPays, formatPrice, formatSigned } from "@/markets/format";
import type { AgentRow, AgentStats, BoardRow, DecisionDetail } from "@/server/agents";
import { toView } from "@/server/agents";
import type { roundsList } from "@/server/api-v1";
import { ASSET_LOGO, BrandCard, C, Frame } from "./frame";

type SeriesView = Awaited<ReturnType<typeof roundsList>>["series"][number];

const hm = (ms: number) => new Date(ms).toISOString().slice(11, 16);
const utc = (ms: number) => `${hm(ms)} UTC`;
const signedPct = (v: number | null) => (v === null ? "–" : `${v >= 0 ? "+" : "−"}${pct(Math.abs(v))}`);

/** An asset's logo; HBAR's mark is black, so it sits on a white disc on the dark card. */
function AssetLogo({ asset, size }: { asset: string; size: number }) {
  const src = ASSET_LOGO[asset];
  if (!src) return null;
  const disc = asset === "HBAR";
  return (
    <div
      style={{
        display: "flex",
        width: size,
        height: size,
        borderRadius: 999,
        background: disc ? "#ffffff" : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: satori draws plain img */}
      <img src={src} width={disc ? size * 0.62 : size} height={disc ? size * 0.62 : size} alt="" />
    </div>
  );
}

/** A drawn face as base64: the renderer can't read the URL-encoded `data:` URI the face library makes. */
const face = (name: string, roll: number) =>
  `data:image/svg+xml;base64,${Buffer.from(agentFaceSvg(name, { roll })).toString("base64")}`;

/** An agent's picture: its upload when satori can draw it (PNG or JPEG), its drawn face otherwise. */
export function agentPicture(row: AgentRow): string {
  const picture = (
    row.settings as { picture?: { kind: string; roll?: number; mime?: string; base64?: string } }
  ).picture;
  if (picture?.kind === "upload" && picture.base64 && /^image\/(png|jpeg)$/.test(picture.mime ?? ""))
    return `data:${picture.mime};base64,${picture.base64}`;
  return face(row.name, picture?.roll ?? 0);
}

function Label({ children }: { children: string }) {
  return <span style={{ fontSize: 24, fontWeight: 500, color: C.ink2 }}>{children}</span>;
}

/** The landing's card: the headline, how it works, and each asset's live price along the foot. */
export function LandingCard({ series }: { series: SeriesView[] | null }) {
  const prices = new Map<string, number>();
  for (const s of series ?? []) if (s.price && !prices.has(s.asset)) prices.set(s.asset, s.price.value);
  return (
    <BrandCard
      footer={
        prices.size > 0 ? (
          <div style={{ display: "flex", gap: 40, alignItems: "center" }}>
            {[...prices].map(([asset, price]) => (
              <div key={asset} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <AssetLogo asset={asset} size={36} />
                <span style={{ fontSize: 28, fontWeight: 600 }}>{asset}</span>
                <span style={{ fontSize: 28, fontWeight: 400, color: C.ink2 }}>{formatPrice(price)}</span>
              </div>
            ))}
          </div>
        ) : null
      }
    />
  );
}

/** A side's price tile, as the ticket shows it: the side, its price in cents, what a dollar pays. */
function SideTile({ up, side }: { up: boolean; side: SeriesView["next"]["up"] }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        gap: 6,
        padding: "22px 26px",
        borderRadius: 24,
        background: up ? C.upSoft : C.downSoft,
      }}
    >
      <span style={{ fontSize: 30, fontWeight: 600, color: up ? C.up : C.down }}>{up ? "Up" : "Down"}</span>
      <span style={{ fontSize: 56, fontWeight: 600 }}>{side ? formatCents(side.priceCents / 100) : "–"}</span>
      <span style={{ fontSize: 22, color: C.ink2 }}>{side ? `pays ${formatPays(side.pays)}` : "closed"}</span>
    </div>
  );
}

/** A series: the live round against its price to beat, and the next round's Up and Down prices. */
export function SeriesCard({ view }: { view: SeriesView }) {
  const strike = view.live.openingPrice;
  const now = view.price?.value ?? null;
  const delta = strike !== null && now !== null ? now - strike : null;
  const behind =
    delta === null
      ? null
      : delta >= 0
        ? SERIES.downNeeds(formatSigned(-delta, strike ?? 0))
        : SERIES.upNeeds(formatSigned(-delta, strike ?? 0));
  return (
    <Frame>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <AssetLogo asset={view.asset} size={60} />
        <span style={{ fontSize: 52, fontWeight: 600, letterSpacing: -1 }}>
          {SERIES.title(view.asset, MARKETS.cadence[view.cadence])}
        </span>
      </div>
      <div style={{ display: "flex", flex: 1, gap: 48, marginTop: 36 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 8 }}>
          <Label>{MARKETS.priceToBeat}</Label>
          <span style={{ fontSize: 64, fontWeight: 600, letterSpacing: -1.5 }}>
            {strike !== null ? formatPrice(strike) : "–"}
          </span>
          {now !== null ? (
            <span style={{ fontSize: 30, color: C.ink2, marginTop: 8 }}>{`Now ${formatPrice(now)}`}</span>
          ) : null}
          {behind ? <span style={{ fontSize: 26, fontWeight: 500, color: C.ink2 }}>{behind}</span> : null}
          <span style={{ fontSize: 24, color: C.ink2, marginTop: "auto" }}>
            {`This round ends at ${utc(view.live.endMs)}`}
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: 440, gap: 14 }}>
          <Label>{`Next round · ${hm(view.next.startMs)}–${utc(view.next.endMs)}`}</Label>
          <div style={{ display: "flex", gap: 16 }}>
            <SideTile up side={view.next.up} />
            <SideTile up={false} side={view.next.down} />
          </div>
        </div>
      </div>
    </Frame>
  );
}

/** The number an agent is ranked by, as its board shows it, with the column's name. */
function measure(kind: string, s: AgentStats): { label: string; value: string } {
  const job = AGENTS.kindMeasure[kind as keyof typeof AGENTS.kindMeasure];
  if (job) return { label: job.column, value: s.measure?.value == null ? "–" : signedPct(s.measure.value) };
  return { label: AGENTS.columns.measure, value: signedPct(s.returnPct) };
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <Label>{label}</Label>
      <span style={{ fontSize: 44, fontWeight: 600 }}>{value}</span>
    </div>
  );
}

/** An agent: its face, name and kind, the number it is ranked by, and its record count on Hedera. */
export function AgentCard({ row, stats }: { row: AgentRow; stats: AgentStats | null }) {
  const view = toView(row);
  const kind = KIND[view.isHouse && view.kind === "news_trader" ? "news_trader" : view.kind];
  const m = stats ? measure(view.kind, stats) : null;
  return (
    <Frame>
      <div style={{ display: "flex", flex: 1, alignItems: "center", gap: 56 }}>
        {/* biome-ignore lint/performance/noImgElement: satori draws plain img */}
        <img
          src={agentPicture(row)}
          width={240}
          height={240}
          alt=""
          style={{ borderRadius: 999, background: C.surface2 }}
        />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 10 }}>
          <span style={{ fontSize: 64, fontWeight: 600, letterSpacing: -1.5 }}>{view.name}</span>
          <span style={{ fontSize: 30, color: C.ink2 }}>
            {`${view.isHouse ? "House · " : ""}${kind.name} · ${kind.line}`}
          </span>
          {stats && m ? (
            <div style={{ display: "flex", gap: 56, marginTop: 28 }}>
              <Stat label={m.label} value={m.value} />
              <Stat label={AGENTS.columns.decisions} value={String(stats.decisions)} />
              {view.kind === "news_trader" ? <Stat label="Win rate" value={pct(stats.winRate, 0)} /> : null}
            </div>
          ) : null}
        </div>
      </div>
      <span style={{ fontSize: 24, color: C.ink2 }}>
        {view.decisionTopicId
          ? `Every decision on Hedera topic ${view.decisionTopicId} before it acts`
          : "Every decision on Hedera before it acts"}
      </span>
    </Frame>
  );
}

/** A decision: who made it, what it did, why in its own words, and where its record is on Hedera. */
export function DecisionCard({ row, d }: { row: AgentRow; d: DecisionDetail }) {
  const view = toView(row);
  const title = d.outcome === "act" ? decisionTitle(d) : HOME.decisions[d.outcome];
  const why = d.why.length > 220 ? `${d.why.slice(0, 217).trimEnd()}…` : d.why;
  return (
    <Frame>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        {/* biome-ignore lint/performance/noImgElement: satori draws plain img */}
        <img src={agentPicture(row)} width={64} height={64} alt="" style={{ borderRadius: 999 }} />
        <span style={{ fontSize: 32, fontWeight: 600 }}>{view.name}</span>
        <span style={{ fontSize: 32, color: C.ink2 }}>{`· ${DECISION.title(d.n)}`}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 20 }}>
        <span style={{ fontSize: 60, fontWeight: 600, letterSpacing: -1.5 }}>
          {d.chance !== null ? `${title} · ${Math.round(d.chance * 100)}% chance` : title}
        </span>
        <span style={{ fontSize: 30, lineHeight: 1.4, color: C.ink2 }}>{why}</span>
      </div>
      <span style={{ fontSize: 24, color: C.ink2 }}>
        {d.decisionSeq && view.decisionTopicId
          ? `Record ${d.decisionSeq} on Hedera topic ${view.decisionTopicId}, written before it acted`
          : "Written to Hedera before it acts"}
      </span>
    </Frame>
  );
}

/** The leaderboard: the top three News traders this season, with the number they are ranked by. */
export function BoardCard({ rows }: { rows: BoardRow[] }) {
  const top = rows.slice(0, 3);
  return (
    <Frame>
      <span style={{ fontSize: 56, fontWeight: 600, letterSpacing: -1.5 }}>{AGENTS.title}</span>
      <span style={{ fontSize: 28, color: C.ink2, marginTop: 8 }}>
        {`${KIND.news_trader.name}s this season, every decision on Hedera before it acts`}
      </span>
      {/* Rows sit under the heading; tied agents share a rank, as on the Agents page, and look alike. */}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 48, gap: 14 }}>
        {top.map((r, i) => (
          <div
            key={r.agent.id}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 22,
              padding: "14px 24px",
              borderRadius: 20,
              background: (r.rank ?? i + 1) === 1 ? C.surface2 : "transparent",
              border: `2px solid ${C.line}`,
            }}
          >
            <span
              style={{
                fontSize: 28,
                fontWeight: 600,
                width: 28,
                color: (r.rank ?? i + 1) === 1 ? C.accent : C.ink2,
              }}
            >
              {String(r.rank ?? i + 1)}
            </span>
            {/* biome-ignore lint/performance/noImgElement: satori draws plain img */}
            <img
              src={face(r.agent.name, r.agent.picture.kind === "face" ? r.agent.picture.roll : 0)}
              width={56}
              height={56}
              alt=""
              style={{ borderRadius: 999 }}
            />
            <span style={{ fontSize: 32, fontWeight: 600, flex: 1 }}>{r.agent.name}</span>
            <span style={{ fontSize: 26, color: C.ink2 }}>{`${r.stats.decisions} decisions`}</span>
            <span style={{ fontSize: 32, fontWeight: 600, width: 150, textAlign: "right" }}>
              {signedPct(r.stats.returnPct)}
            </span>
          </div>
        ))}
      </div>
    </Frame>
  );
}
