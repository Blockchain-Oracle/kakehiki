import type { ReactNode } from "react";

/*
 * Real screens from the live app, each captured in light and dark: the light capture shows in light mode and the
 * dark one in dark, like the app itself. Phones sit in a fluid frame (a status bar holds the island, so it never
 * covers the capture's own header); desktop captures sit in a window.
 */

const FRAME = "linear-gradient(135deg, #24262b 0%, #1c1e22 40%, #18191d 100%)";

/** Both themes of one capture: public/screens/<kind>/<name>-light.webp and -dark.webp. */
function Pair({
  kind,
  name,
  alt,
  eager,
  className,
}: {
  kind: "phone" | "wide";
  name: string;
  alt: string;
  eager?: boolean;
  className: string;
}) {
  const base = `/screens/${kind}/${name}`;
  return (
    <>
      {/* biome-ignore lint/performance/noImgElement: a static export; the files are pre-sized */}
      <img
        src={`${base}-light.webp`}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={`${className} dark:hidden`}
      />
      {/* biome-ignore lint/performance/noImgElement: a static export; the files are pre-sized */}
      <img
        src={`${base}-dark.webp`}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className={`${className} hidden dark:block`}
      />
    </>
  );
}

export function Phone({
  name,
  alt,
  caption,
  eager = false,
  className = "",
}: {
  name: string;
  alt: string;
  caption?: ReactNode;
  /** Above the fold: load at once instead of when scrolled near. */
  eager?: boolean;
  className?: string;
}) {
  return (
    <figure className={`not-prose m-0 flex flex-col items-center gap-3 ${className}`}>
      <div
        className="relative w-full max-w-[17rem] rounded-[3.1rem] p-[3.2%] shadow-[0_24px_60px_-18px_rgb(0_0_0/0.35),0_2px_6px_rgb(0_0_0/0.15)]"
        style={{ background: FRAME }}
      >
        <div className="relative overflow-hidden rounded-[2.75rem] bg-white dark:bg-[#131313]">
          <div aria-hidden className="flex aspect-[100/12] items-center justify-center">
            <span className="h-[52%] w-[31%] rounded-full bg-[#050505]" />
          </div>
          <Pair
            kind="phone"
            name={name}
            alt={alt}
            eager={eager}
            className="block aspect-[390/844] w-full object-cover object-top"
          />
        </div>
      </div>
      {caption ? (
        <figcaption className="max-w-[17rem] text-center text-[13px] leading-snug text-fd-muted-foreground">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

/** Phones side by side; on a phone they scroll sideways instead of shrinking to nothing. */
export function Phones({ children }: { children: ReactNode }) {
  return (
    <div className="not-prose -mx-4 my-8 overflow-x-auto px-4 [scrollbar-width:none]">
      <div className="grid min-w-[36rem] auto-cols-fr grid-flow-col gap-5 sm:min-w-0">{children}</div>
    </div>
  );
}

/** A full-screen desktop capture of the app, framed like a window, zoomable by opening it. */
export function Shot({
  name,
  alt,
  caption,
  path = "",
  eager = false,
}: {
  name: string;
  alt: string;
  caption?: ReactNode;
  /** The page's path, shown in the window's address bar. */
  path?: string;
  eager?: boolean;
}) {
  return (
    <figure className="not-prose my-8">
      <div className="overflow-hidden rounded-[14px] border border-fd-border bg-fd-background shadow-[0_18px_50px_-28px_rgb(0_0_0/0.35)]">
        <div className="flex h-7 items-center gap-1.5 border-b border-fd-border bg-fd-muted px-3">
          <span className="size-2.5 rounded-full bg-fd-border" />
          <span className="size-2.5 rounded-full bg-fd-border" />
          <span className="size-2.5 rounded-full bg-fd-border" />
          <span className="ms-3 truncate font-mono text-[11px] text-fd-muted-foreground">
            kakehiki.84.46.247.92.sslip.io{path}
          </span>
        </div>
        <a href={`/screens/wide/${name}-light.webp`} target="_blank" rel="noreferrer" className="block">
          <Pair kind="wide" name={name} alt={alt} eager={eager} className="block h-auto w-full" />
        </a>
      </div>
      {caption ? (
        <figcaption className="mt-3 text-center text-[13px] text-fd-muted-foreground">{caption}</figcaption>
      ) : null}
    </figure>
  );
}
