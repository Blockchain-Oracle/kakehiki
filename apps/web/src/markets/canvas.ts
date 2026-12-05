/** What the canvas charts share: the theme's colours read from CSS, alpha fills, and the price labels at the edge. */

export interface Palette {
  up: string;
  down: string;
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  wash: string;
  surface: string;
  accent: string;
  mono: string;
}

export function readPalette(el: HTMLElement): Palette {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    up: v("--success"),
    down: v("--critical"),
    ink: v("--neutral1"),
    ink2: v("--neutral2"),
    ink3: v("--neutral3"),
    line: v("--surface3"),
    wash: v("--surface2"),
    surface: v("--surface1"),
    accent: v("--accent1"),
    mono: v("--font-geist-mono") || "ui-monospace, monospace",
  };
}

/** `rgb()`/hex colour with an alpha, for fills drawn from the theme's solid colours. */
export function withAlpha(color: string, alpha: number): string {
  if (color.startsWith("#")) {
    const hex = color.length === 4 ? color.replace(/#(.)(.)(.)/, "#$1$1$2$2$3$3") : color;
    const n = Number.parseInt(hex.slice(1, 7), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m?.[1]) return color;
  const [r, g, b] = m[1].split(/[\s,/]+/);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** A price label at the right edge: quiet for the price to beat, filled in the side's colour for the head. */
export function pill(
  ctx: CanvasRenderingContext2D,
  palette: Palette,
  x: number,
  y: number,
  text: string,
  kind: "quiet" | "head",
  color?: string,
) {
  ctx.font = `500 11px ${palette.mono}`;
  const w = ctx.measureText(text).width + 12;
  const h = 18;
  const top = Math.round(y - h / 2);
  ctx.beginPath();
  ctx.roundRect(x, top, w, h, 6);
  if (kind === "head" && color) {
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = "#fff";
  } else {
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = palette.ink2;
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 6, top + h / 2 + 0.5);
}
