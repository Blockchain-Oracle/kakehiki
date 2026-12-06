"use client";

import { useMemo } from "react";
import { encode } from "uqr";
import { cn } from "./cn";

const FINDER = 7;

/**
 * A QR code a wallet can scan: round dots, rounded finder squares, always dark on white (scanners read inverted codes
 * badly), with the wallet's logo in the middle on the highest error correction so the hidden dots don't matter.
 */
export function QrCode({
  value,
  logo,
  label,
  size = 240,
  className,
}: {
  value: string;
  /** A logo for the centre (the wallet's, or the network's). */
  logo?: string;
  label: string;
  size?: number;
  className?: string;
}) {
  const { data, size: modules } = useMemo(() => encode(value, { ecc: "H", border: 0 }), [value]);
  const hole = logo ? Math.ceil(modules * 0.22) | 1 : 0;
  const start = Math.floor((modules - hole) / 2);
  const inFinder = (x: number, y: number) =>
    (x < FINDER && y < FINDER) ||
    (x >= modules - FINDER && y < FINDER) ||
    (x < FINDER && y >= modules - FINDER);
  const inHole = (x: number, y: number) =>
    hole > 0 && x >= start - 1 && x <= start + hole && y >= start - 1 && y <= start + hole;

  const dots: { x: number; y: number }[] = [];
  data.forEach((row, y) => {
    row.forEach((on, x) => {
      if (on && !inFinder(x, y) && !inHole(x, y)) dots.push({ x, y });
    });
  });
  const finders = [
    [0, 0],
    [modules - FINDER, 0],
    [0, modules - FINDER],
  ] as const;

  return (
    <div className={cn("inline-flex rounded-20 bg-white p-4", className)}>
      <svg
        role="img"
        aria-label={label}
        width={size}
        height={size}
        viewBox={`0 0 ${modules} ${modules}`}
        shapeRendering="geometricPrecision"
      >
        <title>{label}</title>
        {dots.map(({ x, y }) => (
          <circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r={0.42} fill="#131313" />
        ))}
        {finders.map(([x, y]) => (
          <g key={`${x}-${y}`} fill="none" stroke="#131313">
            <rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={1.8} strokeWidth={1} />
            <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.9} fill="#131313" stroke="none" />
          </g>
        ))}
        {logo ? (
          <image
            href={logo}
            x={start + hole * 0.1}
            y={start + hole * 0.1}
            width={hole * 0.8}
            height={hole * 0.8}
            preserveAspectRatio="xMidYMid meet"
          />
        ) : null}
      </svg>
    </div>
  );
}
