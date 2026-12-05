"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/kit/cn";
import { readPalette, withAlpha } from "@/markets/canvas";
import type { ValuePoint } from "@/wallet/value";

const DOT_R = 4;
/** Room around the line so the dot at either end (and above or below) is drawn whole. */
const PAD_Y = 10;
const PAD_X = DOT_R + 3;

/**
 * The account's value over time: one line in the accent colour over a soft fill, a dot at its end, and under the
 * pointer a guide and a dot on the nearest point, which `onHover` hands to the header so it reads that moment's value.
 */
export function ValueChart({
  points,
  label,
  onHover,
  dim = false,
  className,
}: {
  points: readonly ValuePoint[];
  label: string;
  onHover?: (point: ValuePoint | null) => void;
  /** While a new range loads: the old line stays, quieter. */
  dim?: boolean;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const props = useRef({ points, onHover });
  props.current = { points, onHover };
  const redrawRef = useRef<() => void>(() => {});

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;
    let palette = readPalette(wrap);
    let width = 0;
    let height = 0;
    let hover: number | null = null;

    const scales = () => {
      const pts = props.current.points;
      const x0 = pts[0]?.ms ?? 0;
      const x1 = pts.at(-1)?.ms ?? 1;
      let lo = Math.min(...pts.map((p) => p.usd));
      let hi = Math.max(...pts.map((p) => p.usd));
      // A flat line sits in the middle rather than on an edge.
      if (hi - lo < 0.01) {
        lo -= 1;
        hi += 1;
      }
      const xOf = (ms: number) => PAD_X + ((ms - x0) / Math.max(x1 - x0, 1)) * (width - PAD_X * 2);
      const yOf = (usd: number) => PAD_Y + (1 - (usd - lo) / (hi - lo)) * (height - PAD_Y * 2);
      return { xOf, yOf };
    };

    const draw = () => {
      const pts = props.current.points;
      ctx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (pts.length < 2) return;
      const { xOf, yOf } = scales();
      const line = new Path2D();
      pts.forEach((p, i) => {
        if (i === 0) line.moveTo(xOf(p.ms), yOf(p.usd));
        else line.lineTo(xOf(p.ms), yOf(p.usd));
      });
      const fill = new Path2D(line);
      fill.lineTo(xOf(pts.at(-1)?.ms ?? 0), height);
      fill.lineTo(PAD_X, height);
      fill.closePath();
      const gradient = ctx.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, withAlpha(palette.accent, 0.18));
      gradient.addColorStop(1, withAlpha(palette.accent, 0));
      ctx.fillStyle = gradient;
      ctx.fill(fill);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke(line);

      const at = hover === null ? pts.length - 1 : hover;
      const p = pts[at];
      if (!p) return;
      const x = xOf(p.ms);
      const y = yOf(p.usd);
      if (hover !== null) {
        ctx.strokeStyle = palette.ink3;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, height);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.beginPath();
      ctx.arc(x, y, DOT_R + 2, 0, Math.PI * 2);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, DOT_R, 0, Math.PI * 2);
      ctx.fillStyle = palette.accent;
      ctx.fill();
    };
    redrawRef.current = draw;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * window.devicePixelRatio);
      canvas.height = Math.round(height * window.devicePixelRatio);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      draw();
    };

    const onMove = (event: PointerEvent) => {
      const pts = props.current.points;
      if (pts.length < 2) return;
      const x = event.clientX - canvas.getBoundingClientRect().left;
      const { xOf } = scales();
      let best = 0;
      for (let i = 1; i < pts.length; i += 1) {
        if (Math.abs(xOf((pts[i] as ValuePoint).ms) - x) < Math.abs(xOf((pts[best] as ValuePoint).ms) - x))
          best = i;
      }
      if (best !== hover) {
        hover = best;
        props.current.onHover?.(pts[best] ?? null);
        draw();
      }
    };
    const onLeave = () => {
      hover = null;
      props.current.onHover?.(null);
      draw();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const theme = new MutationObserver(() => {
      palette = readPalette(wrap);
      draw();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      ro.disconnect();
      theme.disconnect();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      redrawRef.current = () => {};
    };
  }, []);

  // New points (another range, a fresh read): draw them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the canvas reads the points from its ref
  useEffect(() => redrawRef.current(), [points]);

  return (
    <div
      ref={wrapRef}
      className={cn("relative w-full select-none transition-opacity", dim && "opacity-50", className)}
    >
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 touch-pan-y" />
    </div>
  );
}
