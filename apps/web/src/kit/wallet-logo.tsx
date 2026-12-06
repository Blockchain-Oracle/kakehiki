import { cn } from "./cn";

/**
 * A wallet's own logo (bundled, or the data URI its extension announces) on one tile for every wallet, with a 1 px
 * border, so a logo with its own background and one without sit the same; its first letter when it has none.
 */
export function WalletLogo({
  name,
  logo,
  size = 32,
  className,
}: {
  name: string;
  logo: string;
  size?: number;
  className?: string;
}) {
  if (!logo) {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-12 border border-surface3 bg-surface2 text-button-3 text-neutral1",
          className,
        )}
        style={{ width: size, height: size }}
      >
        {name.slice(0, 1)}
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-12 border border-surface3 bg-surface1",
        className,
      )}
      style={{ width: size, height: size }}
    >
      {/* biome-ignore lint/performance/noImgElement: wallet logos are tiny and may be data URIs from the wallet itself */}
      <img src={logo} alt="" className="size-full object-contain" />
    </span>
  );
}
