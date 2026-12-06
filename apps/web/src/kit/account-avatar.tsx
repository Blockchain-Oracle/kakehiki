import { cn } from "./cn";

/** Two hues from the account id, so the same account always looks the same and two accounts rarely match. */
export function hues(seed: string): [number, number] {
  let hash = 2166136261;
  for (const char of seed) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  const first = Math.abs(hash) % 360;
  return [first, (first + 40 + (Math.abs(hash >> 9) % 80)) % 360];
}

/** A person's account as a colour disc; the wallet's logo sits on its corner when given. */
export function AccountAvatar({
  seed,
  size = 40,
  badge,
  className,
}: {
  seed: string;
  size?: number;
  /** The wallet's logo, shown small on the bottom right. */
  badge?: string;
  className?: string;
}) {
  const [a, b] = hues(seed);
  const badgeSize = Math.round(size * 0.42);
  return (
    <span className={cn("relative inline-flex shrink-0", className)} style={{ width: size, height: size }}>
      <span
        aria-hidden
        className="size-full rounded-full"
        style={{ background: `linear-gradient(135deg, hsl(${a} 85% 62%), hsl(${b} 80% 48%))` }}
      />
      {badge ? (
        // biome-ignore lint/performance/noImgElement: wallet logos are tiny and may be data URIs from the wallet itself
        <img
          src={badge}
          alt=""
          width={badgeSize}
          height={badgeSize}
          className="absolute -right-0.5 -bottom-0.5 rounded-6 border-2 border-surface1 bg-surface1"
          style={{ width: badgeSize, height: badgeSize }}
        />
      ) : null}
    </span>
  );
}
