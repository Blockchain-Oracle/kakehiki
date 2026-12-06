import type { CSSProperties } from "react";

/*
 * The services Kakehiki really works with, as an endless row with faded edges and a slow drift, on one CSS
 * keyframe. The marks are each brand's own (public/logos, sources in context/brand/logos/SOURCES.md), in their
 * own colours; the two black marks (Hedera, HashScan) turn white in dark mode. Hover pauses the row.
 */

export type Brand = { name: string; logo?: string; mono?: boolean };

/** One brand's mark (also used inline in tables). */
export function Logo({
  name,
  mono = false,
  className = "size-[18px]",
}: {
  name: string;
  mono?: boolean;
  className?: string;
}) {
  const file = name.includes(".") ? name : `${name}.svg`;
  return (
    // biome-ignore lint/performance/noImgElement: a static export; the marks are tiny files
    <img
      src={`/logos/${file}`}
      alt=""
      aria-hidden
      className={`inline-block shrink-0 align-[-0.2em] object-contain ${mono ? "dark:invert" : ""} ${className}`}
    />
  );
}

function Mark({ brand }: { brand: Brand }) {
  return (
    <span className="flex shrink-0 items-center gap-2 text-fd-muted-foreground">
      {brand.logo ? <Logo name={brand.logo} mono={brand.mono} className="size-5" /> : null}
      <span className="text-[14px] font-medium whitespace-nowrap">{brand.name}</span>
    </span>
  );
}

export function LogoCloud({ brands, seconds = 50 }: { brands: Brand[]; seconds?: number }) {
  return (
    <div
      className="not-prose group overflow-hidden py-4 [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
      aria-label={brands.map((b) => b.name).join(", ")}
      role="img"
    >
      <div
        className="flex w-max group-hover:[animation-play-state:paused] motion-safe:animate-[marquee_var(--marquee)_linear_infinite]"
        style={{ "--marquee": `${seconds}s` } as CSSProperties}
      >
        {[0, 1].map((copy) => (
          <div key={copy} className="flex gap-11 pe-11" aria-hidden={copy === 1}>
            {brands.map((b) => (
              <Mark key={b.name} brand={b} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
