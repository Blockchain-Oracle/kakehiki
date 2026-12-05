import { PLACES_AHEAD } from "@/copy/web";
import { ButtonLink } from "@/kit/button";
import type { Place } from "./places";

type Ahead = (typeof PLACES_AHEAD)["agents" | "borrow" | "treasury"];

/** A tab whose place opens in a later stage: what it will do, in three lines, and the way to Markets meanwhile. */
export function PlaceAhead({ place, copy }: { place: Place; copy: Ahead }) {
  const Icon = place.icon;
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-var(--nav-height))] max-w-[520px] flex-col justify-center gap-6 px-4 pb-24">
      <div className="flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-16 bg-accent2 text-accent1 [&_svg]:size-6">
          <Icon />
        </span>
        <span className="rounded-8 bg-surface2 px-2 py-1 text-button-4 text-neutral2">
          {PLACES_AHEAD.badge}
        </span>
      </div>
      <div>
        <h1 className="text-heading-2">{copy.title}</h1>
        <p className="pt-3 text-body-1 text-neutral2">{copy.promise}</p>
      </div>
      <ol className="flex flex-col gap-3">
        {copy.points.map((point, index) => (
          <li key={point} className="flex items-start gap-3 text-body-2 text-neutral1">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface2 text-button-4 text-neutral2 tabular-nums">
              {index + 1}
            </span>
            {point}
          </li>
        ))}
      </ol>
      <div>
        <ButtonLink href="/" size="large">
          {PLACES_AHEAD.cta}
        </ButtonLink>
      </div>
    </main>
  );
}
