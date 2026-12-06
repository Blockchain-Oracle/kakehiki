"use client";

import type { Asset } from "@kakehiki/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { MARKETS } from "@/copy/web";
import { hues } from "@/kit/account-avatar";
import { cn } from "@/kit/cn";
import { useHydrated } from "@/kit/use-hydrated";
import { prefersReducedMotion } from "@/kit/use-media-query";
import { liveStream } from "@/live/stream";
import { formatPrice, formatSigned, PRICE_FRESH_MS } from "@/markets/format";
import { pill, readPalette, withAlpha } from "./canvas";
import type { ChartFace } from "./chart-faces";
import { useFloatInside } from "./float-inside";

/**
 * The Window chart (the product's signature): one round's price against its price to beat. A dashed line at the
 * price to beat, the price green above it and red below with a soft fill, the time left washed out to the right, open
 * and close marks, a pulsing head with its price, and a crosshair readout. Drawn on a canvas from the tab's live
 * stream, redrawn when a second arrives and while the head pulses; the y range eases instead of jumping. The faces
 * of everyone who called the round sit on the price at the second they entered (look.md: people and agents competing
 * on the same line).
 */
export interface WindowChartProps {
  asset: Asset;
  startMs: number;
  endMs: number;
  strike: number | null;
  /** Shown before the round starts: a quarter of the round's length by default, so a new round is never empty. */
  leadInMs?: number;
  /** A round after this one to sketch as a ghost band (the next lane's round on a series page). */
  ghost?: { startMs: number; endMs: number } | null;
  /** The settled closing price: the head stops at the close mark. */
  close?: number | null;
  /** The round's calls, drawn as faces on the line (full charts only). */
  faces?: readonly ChartFace[];
  /** "spark": a card's small line, no labels, no crosshair, no pulse. */
  variant?: "full" | "spark";
  className?: string;
  label: string;
}

const PAD = {
  full: { top: 16, right: 92, bottom: 22, left: 8 },
  spark: { top: 4, right: 4, bottom: 4, left: 4 },
};
const EASE = 0.18;
const PULSE_MS = 1_600;
/** A face's radius, and how far a stream second may be from a call's entry to stand for its price. */
const FACE_R = 9;
const FACE_NEAR_MS = 30_000;

/** The price at `at`: the last second at or before it (or the first after), if one is near enough. */
function priceAt(ms: ArrayLike<number>, price: ArrayLike<number>, at: number): number | null {
  let lo = 0;
  let hi = ms.length - 1;
  if (hi < 0) return null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((ms[mid] as number) <= at) lo = mid;
    else hi = mid - 1;
  }
  return Math.abs((ms[lo] as number) - at) <= FACE_NEAR_MS ? (price[lo] as number) : null;
}

export function WindowChart({
  asset,
  startMs,
  endMs,
  strike,
  leadInMs,
  ghost = null,
  close = null,
  faces,
  variant = "full",
  className,
  label,
}: WindowChartProps) {
  const clock = useClock();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ x: number; ms: number; price: number } | null>(null);
  const hoverRef = useRef<{ x: number } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; label: string } | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  useFloatInside(
    tipRef,
    wrapRef,
    tip ? { x: tip.x, above: tip.y - FACE_R - 6, below: tip.y + FACE_R + 6 } : null,
  );
  useFloatInside(readoutRef, wrapRef, hover ? { x: hover.x } : null);
  const hydrated = useHydrated();
  // Where each face was drawn last frame, for its tooltip.
  const placedRef = useRef<{ x: number; y: number; face: ChartFace }[]>([]);
  // Props the frame loop reads without restarting it; a change redraws at once.
  const props = useRef({ asset, startMs, endMs, strike, leadInMs, ghost, close, faces, variant, clock });
  const kickRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    props.current = { asset, startMs, endMs, strike, leadInMs, ghost, close, faces, variant, clock };
    kickRef.current();
  });

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const stream = liveStream();
    const reduced = prefersReducedMotion();
    let palette = readPalette(wrap);
    let width = 0;
    let height = 0;
    let lo = Number.NaN;
    let hi = Number.NaN;
    let shownPrice = Number.NaN;
    let frame = 0;
    let visible = true;
    const images = new Map<string, HTMLImageElement>();
    const imageOf = (src: string) => {
      let img = images.get(src);
      if (!img) {
        img = new Image();
        img.onload = () => kick();
        img.src = src;
        images.set(src, img);
      }
      return img;
    };

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (now: number) => {
      const p = props.current;
      const pad = PAD[p.variant];
      const span = p.endMs - p.startMs;
      const lead = p.leadInMs ?? span / 4;
      const x0 = p.startMs - lead;
      const x1 = p.ghost ? p.ghost.endMs : p.endMs;
      const plotW = Math.max(width - pad.left - pad.right, 1);
      const plotH = Math.max(height - pad.top - pad.bottom, 1);
      const xOf = (ms: number) => pad.left + ((ms - x0) / (x1 - x0)) * plotW;

      const { ms, price } = stream.points(p.asset);
      // The part of the stream this window shows: from the lead-in to the close. Not clipped at this device's clock: a
      // second the feed stamped a moment ahead of it is still the newest price, the one the header shows.
      const until = p.endMs;
      let first = 0;
      while (first < ms.length && (ms[first] as number) < x0) first += 1;
      let last = ms.length - 1;
      while (last >= first && (ms[last] as number) > until) last -= 1;

      // The y range: every price shown and the price to beat, with room; eased toward its target.
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (let i = first; i <= last; i += 1) {
        const v = price[i] as number;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (p.strike !== null) {
        min = Math.min(min, p.strike);
        max = Math.max(max, p.strike);
      }
      if (!Number.isFinite(min)) {
        min = 0;
        max = 1;
      }
      const room = Math.max((max - min) * 0.18, max * 0.00005);
      const targetLo = min - room;
      const targetHi = max + room;
      if (Number.isNaN(lo) || reduced) {
        lo = targetLo;
        hi = targetHi;
      } else {
        lo += (targetLo - lo) * EASE;
        hi += (targetHi - hi) * EASE;
      }
      const easing = Math.abs(targetLo - lo) + Math.abs(targetHi - hi) > (hi - lo) * 0.002;
      const yOf = (v: number) => pad.top + (1 - (v - lo) / (hi - lo)) * plotH;

      ctx.clearRect(0, 0, width, height);

      // Time left: washed out from now to the close.
      const nowX = xOf(Math.min(Math.max(Date.now(), p.startMs), p.endMs));
      if (Date.now() < p.endMs) {
        ctx.fillStyle = withAlpha(palette.wash, 0.45);
        ctx.fillRect(nowX, pad.top - 4, xOf(p.endMs) - nowX, plotH + 8);
      }
      // The ghost round (next lane): a quiet band after the close, named, so it never reads as a price move.
      if (p.ghost) {
        const gx = xOf(p.ghost.startMs);
        ctx.fillStyle = withAlpha(palette.wash, 0.6);
        ctx.fillRect(gx, pad.top - 4, xOf(p.ghost.endMs) - gx, plotH + 8);
        ctx.fillStyle = palette.ink3;
        ctx.font = `11px ${palette.mono}`;
        ctx.textBaseline = "top";
        ctx.textAlign = "left";
        ctx.fillText(MARKETS.nextRound(p.clock.clock(p.ghost.startMs)), gx + 8, pad.top + 4);
      }
      // Open and close marks.
      if (p.variant === "full") {
        ctx.strokeStyle = palette.line;
        ctx.lineWidth = 1;
        for (const at of [p.startMs, p.endMs]) {
          const x = Math.round(xOf(at)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(x, pad.top - 4);
          ctx.lineTo(x, pad.top + plotH + 4);
          ctx.stroke();
        }
        ctx.fillStyle = palette.ink3;
        ctx.font = `11px ${palette.mono}`;
        ctx.textBaseline = "top";
        ctx.textAlign = "center";
        ctx.fillText(p.clock.clock(p.startMs), xOf(p.startMs), height - 16);
        ctx.fillText(p.clock.clock(p.endMs), xOf(p.endMs), height - 16);
      }

      const strikeY = p.strike !== null ? yOf(p.strike) : null;

      // The lead-in before the open is context, drawn quiet; the round itself is coloured against the price to beat.
      const lw = p.variant === "spark" ? 1.5 : 2;
      let open = first;
      while (open <= last && (ms[open] as number) < p.startMs) open += 1;
      if (open > first) {
        const lead = new Path2D();
        const end = Math.min(open, last);
        for (let i = first; i <= end; i += 1) {
          const x = xOf(ms[i] as number);
          const y = yOf(price[i] as number);
          if (i === first) lead.moveTo(x, y);
          else lead.lineTo(x, y);
        }
        ctx.strokeStyle = palette.ink3;
        ctx.lineWidth = lw;
        ctx.lineJoin = "round";
        ctx.stroke(lead);
      }

      // The round, green above the price to beat and red below, with a soft fill to it.
      if (last >= open) {
        const path = new Path2D();
        for (let i = open; i <= last; i += 1) {
          const x = xOf(ms[i] as number);
          const y = yOf(price[i] as number);
          if (i === open) path.moveTo(x, y);
          else path.lineTo(x, y);
        }
        const lastX = xOf(ms[last] as number);
        const firstX = xOf(ms[open] as number);
        if (strikeY === null) {
          ctx.strokeStyle = palette.ink2;
          ctx.lineWidth = lw;
          ctx.stroke(path);
        } else {
          for (const [color, above] of [
            [palette.up, true],
            [palette.down, false],
          ] as const) {
            ctx.save();
            ctx.beginPath();
            if (above) ctx.rect(0, 0, width, strikeY);
            else ctx.rect(0, strikeY, width, height - strikeY);
            ctx.clip();
            const fill = new Path2D(path);
            fill.lineTo(lastX, strikeY);
            fill.lineTo(firstX, strikeY);
            fill.closePath();
            const gradient = ctx.createLinearGradient(
              0,
              above ? pad.top : strikeY,
              0,
              above ? strikeY : pad.top + plotH,
            );
            gradient.addColorStop(above ? 0 : 1, withAlpha(color, 0.16));
            gradient.addColorStop(above ? 1 : 0, withAlpha(color, 0.02));
            ctx.fillStyle = gradient;
            ctx.fill(fill);
            ctx.strokeStyle = color;
            ctx.lineWidth = lw;
            ctx.lineJoin = "round";
            ctx.stroke(path);
            ctx.restore();
          }
        }
      }

      // The price to beat: a dashed line with its value.
      if (strikeY !== null && p.strike !== null) {
        ctx.save();
        ctx.setLineDash(p.variant === "spark" ? [3, 3] : [5, 4]);
        ctx.strokeStyle = palette.ink3;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, Math.round(strikeY) + 0.5);
        ctx.lineTo(pad.left + plotW, Math.round(strikeY) + 0.5);
        ctx.stroke();
        ctx.restore();
        if (p.variant === "full")
          pill(ctx, palette, width - pad.right + 8, strikeY, formatPrice(p.strike), "quiet");
      }

      // The faces: each call on the price at the second it entered (a call made before the open sits on the open
      // mark, on the price to beat), ringed in its side's colour, yours ringed again in pink; a face that would cover
      // another steps away from it, up for Up and down for Down.
      const placed: { x: number; y: number; face: ChartFace }[] = [];
      if (p.variant === "full" && p.faces?.length) {
        for (const face of p.faces) {
          const early = face.ms < p.startMs;
          const v = early ? (p.strike ?? priceAt(ms, price, p.startMs)) : priceAt(ms, price, face.ms);
          if (v === null || face.ms > p.endMs) continue;
          const x = xOf(early ? p.startMs : Math.min(face.ms, until));
          let y = yOf(v);
          for (let tries = 0; tries < 6; tries += 1) {
            if (!placed.some((q) => Math.hypot(q.x - x, q.y - y) < FACE_R * 1.7)) break;
            y += (face.side === "up" ? -1 : 1) * FACE_R * 1.2;
          }
          placed.push({ x, y, face });
          const ring = face.side === "up" ? palette.up : palette.down;
          if (face.you) {
            ctx.beginPath();
            ctx.arc(x, y, FACE_R + 4.5, 0, Math.PI * 2);
            ctx.strokeStyle = palette.accent;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(x, y, FACE_R + 2, 0, Math.PI * 2);
          ctx.fillStyle = ring;
          ctx.fill();
          ctx.save();
          ctx.beginPath();
          ctx.arc(x, y, FACE_R, 0, Math.PI * 2);
          ctx.clip();
          const img = face.src ? imageOf(face.src) : null;
          if (img?.complete && img.naturalWidth > 0) {
            ctx.drawImage(img, x - FACE_R, y - FACE_R, FACE_R * 2, FACE_R * 2);
          } else if (face.src) {
            ctx.fillStyle = palette.wash;
            ctx.fillRect(x - FACE_R, y - FACE_R, FACE_R * 2, FACE_R * 2);
          } else {
            const [a, b] = hues(face.seed);
            const disc = ctx.createLinearGradient(x - FACE_R, y - FACE_R, x + FACE_R, y + FACE_R);
            disc.addColorStop(0, `hsl(${a} 85% 62%)`);
            disc.addColorStop(1, `hsl(${b} 80% 48%)`);
            ctx.fillStyle = disc;
            ctx.fillRect(x - FACE_R, y - FACE_R, FACE_R * 2, FACE_R * 2);
          }
          ctx.restore();
        }
      }
      placedRef.current = placed;

      // The head: the newest second, pulsing, with its price.
      let pulsing = false;
      if (last >= first) {
        const headMs = ms[last] as number;
        const headPrice = price[last] as number;
        const hx = xOf(headMs);
        const hy = yOf(headPrice);
        const color = p.strike === null ? palette.ink : headPrice >= p.strike ? palette.up : palette.down;
        // Pulses only while seconds keep arriving: wall-clock time against the second's own stamp (the frame's
        // timestamp counts from page load, so it can't be compared with it).
        const wall = Date.now();
        const live = wall < p.endMs && wall - headMs <= PRICE_FRESH_MS && p.close == null;
        if (live && !reduced && p.variant === "full") {
          const t = (now % PULSE_MS) / PULSE_MS;
          ctx.beginPath();
          ctx.arc(hx, hy, 4 + t * 10, 0, Math.PI * 2);
          ctx.fillStyle = withAlpha(color, 0.28 * (1 - t));
          ctx.fill();
          pulsing = true;
        }
        ctx.beginPath();
        ctx.arc(hx, hy, p.variant === "spark" ? 2.5 : 4, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        if (p.variant === "full") {
          ctx.lineWidth = 2;
          ctx.strokeStyle = palette.surface;
          ctx.stroke();
          // The pill rolls toward the newest second, then lands on it exactly once it reads the same, so it never
          // rests a cent away from the live price above the chart.
          if (Number.isNaN(shownPrice) || reduced) shownPrice = headPrice;
          else shownPrice += (headPrice - shownPrice) * 0.25;
          if (formatPrice(shownPrice) === formatPrice(headPrice)) shownPrice = headPrice;
          const rolling = shownPrice !== headPrice;
          pulsing ||= rolling;
          // Keep the head's label clear of the price-to-beat label.
          const labelY =
            strikeY !== null && Math.abs(hy - strikeY) < 20 ? strikeY + (hy < strikeY ? -20 : 20) : hy;
          pill(ctx, palette, width - pad.right + 8, labelY, formatPrice(shownPrice), "head", color);
        }
      }

      // The crosshair.
      const h = hoverRef.current;
      if (h && p.variant === "full") {
        ctx.strokeStyle = palette.ink3;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(h.x) + 0.5, pad.top - 4);
        ctx.lineTo(Math.round(h.x) + 0.5, pad.top + plotH + 4);
        ctx.stroke();
      }

      return pulsing || easing;
    };

    const loop = (now: number) => {
      frame = 0;
      if (!visible) return;
      const again = draw(now);
      if (again) frame = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!frame && visible) frame = requestAnimationFrame(loop);
    };
    kickRef.current = kick;

    // Hover: the second under the pointer, read back as a readout.
    const onMove = (event: PointerEvent) => {
      if (props.current.variant !== "full") return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const onFace = placedRef.current.findLast((q) => Math.hypot(q.x - x, q.y - y) <= FACE_R + 3);
      setTip(onFace ? { x: onFace.x, y: onFace.y, label: onFace.face.label } : null);
      // On a face, its tooltip says who and when; the price readout would sit on top of it.
      if (onFace) {
        hoverRef.current = null;
        setHover(null);
        kick();
        return;
      }
      const p = props.current;
      const pad = PAD.full;
      const span = p.endMs - p.startMs;
      const x0 = p.startMs - (p.leadInMs ?? span / 4);
      const x1 = p.ghost ? p.ghost.endMs : p.endMs;
      const at = x0 + ((x - pad.left) / Math.max(width - pad.left - pad.right, 1)) * (x1 - x0);
      const { ms, price } = stream.points(p.asset);
      let best = -1;
      let bestD = Number.POSITIVE_INFINITY;
      for (let i = ms.length - 1; i >= 0; i -= 1) {
        const d = Math.abs((ms[i] as number) - at);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
        if ((ms[i] as number) < at - 5_000) break;
      }
      if (best < 0 || bestD > 3_000) {
        hoverRef.current = null;
        setHover(null);
      } else {
        const bx = pad.left + (((ms[best] as number) - x0) / (x1 - x0)) * (width - pad.left - pad.right);
        hoverRef.current = { x: bx };
        setHover({ x: bx, ms: ms[best] as number, price: price[best] as number });
      }
      kick();
    };
    const onLeave = () => {
      hoverRef.current = null;
      setHover(null);
      setTip(null);
      kick();
    };

    resize();
    kick();
    const ro = new ResizeObserver(() => {
      resize();
      kick();
    });
    ro.observe(wrap);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      if (visible) kick();
    });
    io.observe(wrap);
    const theme = new MutationObserver(() => {
      palette = readPalette(wrap);
      kick();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const unsubscribe = stream.subscribe(kick);
    // The wash and the head move with the clock even when no second arrives.
    const ticker = setInterval(kick, 1_000);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      theme.disconnect();
      unsubscribe();
      clearInterval(ticker);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      kickRef.current = () => {};
    };
  }, []);

  return (
    <div ref={wrapRef} className={cn("relative w-full select-none", className)}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 touch-pan-y" />
      {/* Who called reads "You" only in the browser, which knows the account: listed once hydrated. */}
      {hydrated && variant === "full" && faces?.length ? (
        <ul className="sr-only" aria-label={MARKETS.callsOnRound(faces.length)}>
          {faces.map((face) => (
            <li key={face.key}>{face.label}</li>
          ))}
        </ul>
      ) : null}
      {tip ? (
        <div
          ref={tipRef}
          role="tooltip"
          className="pointer-events-none absolute z-2 whitespace-nowrap rounded-8 border border-surface3 bg-surface1 px-2 py-1 text-body-4 text-neutral1 shadow-short tabular-nums"
        >
          {tip.label}
        </div>
      ) : null}
      {hover && variant === "full" ? (
        <div
          ref={readoutRef}
          className="pointer-events-none absolute top-0 z-1 whitespace-nowrap rounded-8 border border-surface3 bg-surface1 px-2 py-1 font-mono text-body-4 text-neutral1 shadow-short"
        >
          {clock.clock(hover.ms, true)} · {formatPrice(hover.price)}
          {strike !== null ? (
            <span className={hover.price >= strike ? "text-up" : "text-down"}>
              {" "}
              · {formatSigned(hover.price - strike, strike)} {MARKETS.vsLine}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
