/**
 * The mark: a round in one glyph. The stem is the moment a round opens, the arms the two calls leaving its
 * opening price, the dashed line the price to beat. Drawn from context/brand/mark.svg.
 */
export function Mark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="16" fill="var(--accent1)" />
      <g fill="none" stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 14V50" strokeWidth="7" />
        <path d="M44 14L20 32L44 50" strokeWidth="7" />
        <path d="M34 32H50" strokeWidth="3.5" strokeDasharray="5 6" />
      </g>
    </svg>
  );
}

/** Mark and wordmark; the wordmark can hide where the nav is tight (`wordmarkClassName`). */
export function Logo({ size = 28, wordmarkClassName = "" }: { size?: number; wordmarkClassName?: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Mark size={size} />
      <span
        className={`text-[1.25rem] leading-none font-medium tracking-[-0.02em] text-neutral1 ${wordmarkClassName}`}
      >
        Kakehiki
      </span>
    </span>
  );
}
