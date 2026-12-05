import { cn } from "./cn";

/** A wallet's own logo (a file, or the data URI its extension announces); its first letter when it has none. */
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
          "inline-flex shrink-0 items-center justify-center rounded-8 bg-surface3 text-button-3 text-neutral1",
          className,
        )}
        style={{ width: size, height: size }}
      >
        {name.slice(0, 1)}
      </span>
    );
  }
  return (
    // biome-ignore lint/performance/noImgElement: wallet logos are tiny and may be data URIs from the wallet itself
    <img
      src={logo}
      alt=""
      width={size}
      height={size}
      className={cn("shrink-0 rounded-8 object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}
