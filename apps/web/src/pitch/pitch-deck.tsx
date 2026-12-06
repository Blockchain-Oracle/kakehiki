import { ArrowRight, Check, ExternalLink } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { BRAND, DOCS_URL } from "@/copy/brand";
import { DEMO } from "@/copy/demo";
import { PITCH } from "@/copy/pitch";
import { ButtonLink } from "@/kit/button";

/** The live slide's counts, in the order a judge reads the product; each one is a /demo section. */
const LIVE = ["decisions", "jobs", "house", "rounds", "calls", "prices", "vault", "schedules"] as const;

type Totals = Record<string, number | null> | null;

const SLIDES = 8;

/**
 * The deck: one screen per slide, snapped on scroll from the root (`data-deck`, globals.css) so each slide lands
 * under the nav, and readable as a plain page on a phone; a slide taller than the screen still scrolls freely. Words come from `copy/pitch.ts`; the live slide's numbers are this deployment's.
 */
export function PitchDeck({ totals }: { totals: Totals | undefined }) {
  return (
    <div data-deck>
      <Slide n={1}>
        <p className="text-button-3 text-accent1">{PITCH.title.eyebrow}</p>
        <h1 className="max-w-[16ch] text-balance text-heading-1 text-neutral1 max-sm:text-heading-2">
          {BRAND.headline}
        </h1>
        <p className="max-w-[60ch] text-pretty text-body-1 text-neutral2">{BRAND.subheadline}</p>
        <p className="text-subheading-1 text-neutral1">{BRAND.motto}</p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/demo" variant="branded" size="large">
            {PITCH.title.try}
          </ButtonLink>
          <ButtonLink href={DOCS_URL} emphasis="secondary" size="large">
            {PITCH.title.docs}
          </ButtonLink>
        </div>
      </Slide>

      <Slide n={2} eyebrow={PITCH.problem.eyebrow} title={PITCH.problem.title}>
        <ol className="grid gap-4 md:grid-cols-3">
          {PITCH.problem.points.map((p, i) => (
            <li key={p.head} className="flex flex-col gap-2 rounded-20 border border-surface3 p-6">
              <span className="text-body-3 text-neutral2 tabular-nums">{i + 1}</span>
              <h3 className="text-subheading-1 text-neutral1">{p.head}</h3>
              <p className="text-body-2 text-neutral2">{p.body}</p>
            </li>
          ))}
        </ol>
      </Slide>

      <Slide n={3} eyebrow={PITCH.product.eyebrow} title={PITCH.product.title}>
        <ul className="grid gap-4 md:grid-cols-2">
          {PITCH.product.cards.map((c) => (
            <li key={c.head}>
              <Link
                href={c.href}
                className="group flex h-full flex-col gap-2 rounded-20 border border-surface3 p-6 hover:bg-surface1-hovered"
              >
                <span className="flex items-center gap-2 text-subheading-1 text-neutral1">
                  {c.head}
                  <ArrowRight
                    aria-hidden
                    className="size-4 text-neutral2 transition-transform group-hover:translate-x-0.5"
                  />
                </span>
                <span className="text-body-2 text-neutral2">{c.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Slide>

      <Slide n={4} eyebrow={PITCH.decides.eyebrow} title={PITCH.decides.title}>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {PITCH.decides.steps.map((step, i) => (
            <li
              key={step}
              className="flex flex-col gap-2 rounded-16 bg-surface2 p-4 text-body-2 text-neutral1"
            >
              <span className="flex size-7 items-center justify-center rounded-full bg-accent2 text-button-4 text-accent1-ink tabular-nums">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <Diagram name="decision" alt={PITCH.decides.alt} width={1568} height={868} />
      </Slide>

      <Slide n={5} eyebrow={PITCH.live.eyebrow} title={PITCH.live.title}>
        {totals === null ? (
          <p className="text-body-1 text-neutral2">{PITCH.live.failed}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {LIVE.map((id) => {
              const n = totals?.[id];
              return (
                <li key={id}>
                  <Link
                    href={`/demo#${id}`}
                    className="flex h-full flex-col gap-1 rounded-16 bg-surface2 p-4 hover:bg-surface2-hovered"
                  >
                    <span className="text-heading-2 text-neutral1 tabular-nums">
                      {typeof n === "number" ? n.toLocaleString("en-US") : PITCH.live.none}
                    </span>
                    <span className="text-body-3 text-neutral2">{DEMO.sections[id].title}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-3 text-neutral2">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full bg-success" aria-hidden />
            {PITCH.live.read}
          </span>
          <Link href="/demo" className="inline-flex items-center gap-1 text-accent1 hover:underline">
            {PITCH.live.open}
            <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </p>
      </Slide>

      <Slide n={6} eyebrow={PITCH.hedera.eyebrow} title={PITCH.hedera.title}>
        <ul className="flex flex-col divide-y divide-surface3 rounded-20 border border-surface3">
          {PITCH.hedera.rows.map((r) => (
            <li key={r.service} className="grid gap-1 px-5 py-4 md:grid-cols-[240px_minmax(0,1fr)] md:gap-6">
              <span className="flex items-center gap-2 text-subheading-2 text-neutral1">
                <Check aria-hidden className="size-4 shrink-0 text-success" />
                {r.service}
              </span>
              <span className="text-body-2 text-neutral2">{r.use}</span>
            </li>
          ))}
        </ul>
      </Slide>

      <Slide n={7} eyebrow={PITCH.system.eyebrow} title={PITCH.system.title}>
        <Diagram name="system" alt={PITCH.system.alt} width={1568} height={778} />
      </Slide>

      <Slide n={8} eyebrow={PITCH.close.eyebrow} title={PITCH.close.title}>
        <div className="flex flex-wrap gap-3">
          {PITCH.close.links.map((l, i) => (
            <ButtonLink
              key={l.href}
              href={l.href}
              variant={i === 0 ? "branded" : undefined}
              emphasis={i === 0 ? undefined : "secondary"}
              size="large"
            >
              {l.label}
            </ButtonLink>
          ))}
        </div>
        <p className="flex flex-wrap gap-x-5 gap-y-2 text-body-2">
          <a href={DOCS_URL} className="inline-flex items-center gap-1 text-accent1 hover:underline">
            {PITCH.close.docs}
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
          <a
            href={`${DOCS_URL}/llms-full.txt`}
            className="inline-flex items-center gap-1 text-accent1 hover:underline"
          >
            {PITCH.close.llms}
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
        </p>
        <p className="text-subheading-1 text-neutral1">{BRAND.motto}</p>
      </Slide>
    </div>
  );
}

function Slide({
  n,
  eyebrow,
  title,
  children,
}: {
  n: number;
  eyebrow?: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={PITCH.slideLabel(n, SLIDES)}
      className="flex min-h-[calc(100dvh-var(--nav-height))] snap-start items-center border-b border-surface3 last:border-b-0"
    >
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 px-4 py-16 sm:px-6">
        {eyebrow ? (
          <div className="flex flex-col gap-3">
            <p className="text-button-3 text-accent1">{eyebrow}</p>
            {title ? (
              <h2 className="max-w-[24ch] text-balance text-heading-2 text-neutral1">{title}</h2>
            ) : null}
          </div>
        ) : null}
        {children}
        <p className="text-body-4 text-neutral3 tabular-nums">
          {n} / {SLIDES}
        </p>
      </div>
    </section>
  );
}

/** A diagram from `.github/diagrams`, rendered light and dark; the theme picks one. */
function Diagram({ name, alt, width, height }: { name: string; alt: string; width: number; height: number }) {
  return (
    <a
      href={`/pitch/${name}-dark.webp`}
      target="_blank"
      rel="noopener"
      aria-label={`${alt} (${PITCH.fullSize})`}
      className="block overflow-hidden rounded-20 border border-surface3 bg-surface1 hover:border-neutral3"
    >
      {/* biome-ignore lint/performance/noImgElement: static diagrams, already sized WebP */}
      <img
        src={`/pitch/${name}-light.webp`}
        alt={alt}
        width={width}
        height={height}
        className="h-auto w-full dark:hidden"
      />
      {/* biome-ignore lint/performance/noImgElement: static diagrams, already sized WebP */}
      <img
        src={`/pitch/${name}-dark.webp`}
        alt={alt}
        width={width}
        height={height}
        className="hidden h-auto w-full dark:block"
      />
    </a>
  );
}
