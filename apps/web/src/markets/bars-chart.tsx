"use client";

import type { Asset } from "@kakehiki/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { MARKETS } from "@/copy/web";
import { cn } from "@/kit/cn";
import { prefersReducedMotion } from "@/kit/use-media-query";
import { liveStream } from "@/live/stream";
import { pill, readPalette, withAlpha } from "./canvas";
import { useFloatInside } from "./float-inside";
import { formatPrice, formatSigned } from "./format";
import { type Bar, foldSeconds } from "./history";

/**
 * The chart's other views: history at an interval (candles or a line of closes), or the round so far as candles. The
 * newest candle keeps moving with the tab's live seconds, so history never goes stale under the price. The price to
 * beat stays drawn across it as the dashed line, so every view answers the same question.
 */
export type BarsSource =
  | { kind: "history"; bars: readonly Bar[]; intervalMs: number }
  | { kind: "round"; startMs: number; endMs: number; bucketMs: number };

interface Props {
  asset: Asset;
  source: BarsSource;
  style: "line" | "candles";
  strike: number | null;
  className?: string;
  label: string;
}

const PAD = { top: 16, right: 92, bottom: 22, left: 8 };
/** A candle's slot: the body takes most of it. */
const SLOT_PX = 8;
const EASE = 0.2;

function lowerBound(ms: readonly number[], at: number): number {
  let lo = 0;
  let hi = ms.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((ms[mid] as number) < at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function BarsChart({ asset, source, style, strike, className, label }: Props) {
  const clock = useClock();
  const wrapRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<{ x: number; bar: Bar; bucketMs: number } | null>(null);
  const hoverRef = useRef<number | null>(null);
  useFloatInside(readoutRef, wrapRef, hover ? { x: hover.x } : null);
  const props = useRef({ asset, source, style, strike, clock });
  const kickRef = useRef<() => void>(() => {});
  // The bars drawn last frame and their x positions, for the crosshair.
  const shown = useRef<{ bars: Bar[]; xs: number[]; bucketMs: number }>({
    bars: [],
    xs: [],
    bucketMs: 60_000,
  });
  useLayoutEffect(() => {
    props.current = { asset, source, style, strike, clock };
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
    let frame = 0;
    let visible = true;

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

    /** The candles to draw this frame, with the live seconds folded into the newest. */
    const barsNow = (): { bars: Bar[]; bucketMs: number; x0: number; x1: number } => {
      const p = props.current;
      const { ms, price } = stream.points(p.asset);
      const plotW = Math.max(width - PAD.left - PAD.right, 1);
      if (p.source.kind === "round") {
        const { startMs, endMs, bucketMs } = p.source;
        const x0 = startMs - (endMs - startMs) / 4;
        const bars: Bar[] = [];
        const from = lowerBound(ms, x0);
        const to = lowerBound(ms, endMs + 1);
        foldSeconds(bars, bucketMs, ms.slice(from, to), price.slice(from, to));
        return { bars, bucketMs, x0, x1: endMs };
      }
      const { intervalMs } = p.source;
      const count = Math.max(Math.floor(plotW / SLOT_PX) - 2, 10);
      const base = p.source.bars;
      const bars: Bar[] = base.slice(-count).map((b) => b);
      const last = bars.at(-1);
      if (last) bars[bars.length - 1] = [...last];
      // Seconds since the newest candle opened move it (or open the next one).
      const since = last ? last[0] : Date.now() - intervalMs;
      const from = lowerBound(ms, since);
      foldSeconds(bars, intervalMs, ms.slice(from), price.slice(from));
      const shownBars = bars.slice(-count);
      const first = shownBars[0];
      const x0 = first ? first[0] : Date.now() - count * intervalMs;
      return { bars: shownBars, bucketMs: intervalMs, x0, x1: x0 + (count + 2) * intervalMs };
    };

    const draw = () => {
      const p = props.current;
      const plotW = Math.max(width - PAD.left - PAD.right, 1);
      const plotH = Math.max(height - PAD.top - PAD.bottom, 1);
      const { bars, bucketMs, x0, x1 } = barsNow();
      const slot = (bucketMs / (x1 - x0)) * plotW;
      const xOf = (ms: number) => PAD.left + ((ms - x0) / (x1 - x0)) * plotW;

      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (const [, , high, low, close] of bars) {
        const top = p.style === "candles" ? high : close;
        const bottom = p.style === "candles" ? low : close;
        if (bottom < min) min = bottom;
        if (top > max) max = top;
      }
      if (p.strike !== null && Number.isFinite(min)) {
        min = Math.min(min, p.strike);
        max = Math.max(max, p.strike);
      }
      if (!Number.isFinite(min)) {
        min = 0;
        max = 1;
      }
      const room = Math.max((max - min) * 0.12, max * 0.00005);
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
      const yOf = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * plotH;

      ctx.clearRect(0, 0, width, height);

      // The round's time left, washed out, as on the Window chart.
      if (p.source.kind === "round" && Date.now() < p.source.endMs) {
        const nowX = xOf(Math.max(Date.now(), p.source.startMs));
        ctx.fillStyle = withAlpha(palette.wash, 0.45);
        ctx.fillRect(nowX, PAD.top - 4, xOf(p.source.endMs) - nowX, plotH + 8);
      }

      // Time labels along the bottom: four, on the interval's own scale.
      ctx.fillStyle = palette.ink2;
      ctx.font = `11px ${palette.mono}`;
      ctx.textBaseline = "top";
      ctx.textAlign = "center";
      const daily = bucketMs >= 86_400_000;
      for (let i = 1; i <= 3; i += 1) {
        const at = x0 + ((x1 - x0) * i) / 4;
        const text = daily ? p.clock.monthDay(at) : p.clock.clock(at);
        ctx.fillText(text, xOf(at), height - 16);
      }

      const xs: number[] = [];
      if (p.style === "candles") {
        const body = Math.max(Math.min(slot * 0.7, 14), 1.5);
        for (const [ms, open, high, low, close] of bars) {
          const cx = xOf(ms + bucketMs / 2);
          xs.push(cx);
          const color = close >= open ? palette.up : palette.down;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(Math.round(cx) + 0.5, yOf(high));
          ctx.lineTo(Math.round(cx) + 0.5, yOf(low));
          ctx.stroke();
          const top = yOf(Math.max(open, close));
          const h = Math.max(yOf(Math.min(open, close)) - top, 1);
          ctx.fillStyle = color;
          ctx.fillRect(cx - body / 2, top, body, h);
        }
      } else if (bars.length > 0) {
        const path = new Path2D();
        bars.forEach(([ms, , , , close], i) => {
          const x = xOf(ms + bucketMs / 2);
          xs.push(x);
          if (i === 0) path.moveTo(x, yOf(close));
          else path.lineTo(x, yOf(close));
        });
        const fill = new Path2D(path);
        fill.lineTo(xs.at(-1) as number, PAD.top + plotH);
        fill.lineTo(xs[0] as number, PAD.top + plotH);
        fill.closePath();
        const gradient = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + plotH);
        gradient.addColorStop(0, withAlpha(palette.accent, 0.16));
        gradient.addColorStop(1, withAlpha(palette.accent, 0));
        ctx.fillStyle = gradient;
        ctx.fill(fill);
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.stroke(path);
      }
      shown.current = { bars, xs, bucketMs };

      // The price to beat across every view.
      const strikeY = p.strike !== null ? yOf(p.strike) : null;
      if (strikeY !== null && p.strike !== null) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = palette.ink3;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD.left, Math.round(strikeY) + 0.5);
        ctx.lineTo(PAD.left + plotW, Math.round(strikeY) + 0.5);
        ctx.stroke();
        ctx.restore();
        pill(ctx, palette, width - PAD.right + 8, strikeY, formatPrice(p.strike), "quiet");
      }

      // The newest price at the edge, in the colour of the side it's on.
      const head = bars.at(-1);
      if (head) {
        const close = head[4];
        const y = yOf(close);
        const color = p.strike === null ? palette.accent : close >= p.strike ? palette.up : palette.down;
        const labelY =
          strikeY !== null && Math.abs(y - strikeY) < 20 ? strikeY + (y < strikeY ? -20 : 20) : y;
        pill(ctx, palette, width - PAD.right + 8, labelY, formatPrice(close), "head", color);
      }

      const h = hoverRef.current;
      if (h !== null) {
        ctx.strokeStyle = palette.ink3;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(h) + 0.5, PAD.top - 4);
        ctx.lineTo(Math.round(h) + 0.5, PAD.top + plotH + 4);
        ctx.stroke();
      }
      return easing;
    };

    const loop = () => {
      frame = 0;
      if (!visible) return;
      if (draw()) frame = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (!frame && visible) frame = requestAnimationFrame(loop);
    };
    kickRef.current = kick;

    const onMove = (event: PointerEvent) => {
      const x = event.clientX - canvas.getBoundingClientRect().left;
      const { bars, xs, bucketMs } = shown.current;
      let best = -1;
      let bestD = Number.POSITIVE_INFINITY;
      xs.forEach((bx, i) => {
        const d = Math.abs(bx - x);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      const bar = bars[best];
      if (!bar || bestD > 24) {
        hoverRef.current = null;
        setHover(null);
      } else {
        hoverRef.current = xs[best] as number;
        setHover({ x: xs[best] as number, bar, bucketMs });
      }
      kick();
    };
    const onLeave = () => {
      hoverRef.current = null;
      setHover(null);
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

  const daily = hover ? hover.bucketMs >= 86_400_000 : false;
  return (
    <div ref={wrapRef} className={cn("relative w-full select-none", className)}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 touch-pan-y" />
      {hover ? (
        <div
          ref={readoutRef}
          className="pointer-events-none absolute top-0 z-1 whitespace-nowrap rounded-8 border border-surface3 bg-surface1 px-2 py-1 font-mono text-body-4 text-neutral1 shadow-short"
        >
          {daily ? clock.monthDay(hover.bar[0]) : clock.clock(hover.bar[0])} ·{" "}
          {style === "candles"
            ? MARKETS.ohlc(
                formatPrice(hover.bar[1]),
                formatPrice(hover.bar[2]),
                formatPrice(hover.bar[3]),
                formatPrice(hover.bar[4]),
              )
            : formatPrice(hover.bar[4])}
          {strike !== null ? (
            <span className={hover.bar[4] >= strike ? "text-up" : "text-down"}>
              {" "}
              · {formatSigned(hover.bar[4] - strike, strike)} {MARKETS.vsLine}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
