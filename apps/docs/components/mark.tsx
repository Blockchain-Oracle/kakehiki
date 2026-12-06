/**
 * Kakehiki's mark, the same glyph as the app's icon: a round in one stroke. The stem is the moment a round
 * opens, the arms are the two calls (Up, Down) leaving its opening price, the dashed line is the price to beat.
 */
export function Mark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Kakehiki"
      className={className}
    >
      <rect width="64" height="64" rx="16" fill="#FF37C7" />
      <g fill="none" stroke="#FFFFFF" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 14V50" strokeWidth="7" />
        <path d="M44 14L20 32L44 50" strokeWidth="7" />
        <path d="M34 32H50" strokeWidth="3.5" strokeDasharray="5 6" />
      </g>
    </svg>
  );
}

/** The Hedera logomark (brand.hedera.com), black on light and white on dark. */
export function HederaMark({ className = "size-[1em]" }: { className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: a static export with unoptimized images
    <img src="/logos/hbar.svg" alt="" aria-hidden className={`inline-block dark:invert ${className}`} />
  );
}
