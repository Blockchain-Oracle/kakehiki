"use client";

import { Popover } from "@base-ui/react/popover";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TOUR } from "@/copy/web";
import { Button } from "@/kit/button";
import { useHydrated } from "@/kit/use-hydrated";
import { useConnections } from "@/wallet/active-account";
import { useShell } from "./shell-state";

/** The steps this browser has seen, or "skip" once it said no to the tour. */
export const TOUR_KEY = "kakehiki-tour";
/** Let the page settle (live cards, the wallet restoring) before the first step points at anything; look again this
 * often while the live card streams in, for at most this many looks per page. */
const LOOK_EVERY_MS = 1_200;
const LOOKS = 10;

type StepId = keyof typeof TOUR.steps;

interface TourStep {
  id: StepId;
  /** Where it points, first match that is on screen: under 768 px the nav's tabs fold into the logo menu. */
  anchors: readonly string[];
}

/** In order. The tour starts only where the first one is (Markets): the rest point at what the page around it has. */
const STEPS: readonly TourStep[] = [
  { id: "call", anchors: ['[data-tour="call"]'] },
  { id: "agents", anchors: ['[data-tour="agents"]', '[data-tour="menu"]'] },
  { id: "talk", anchors: ['[data-tour="talk"]'] },
];

const onScreen = (el: Element) => {
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};

const anchorOf = (step: TourStep): HTMLElement | null => {
  for (const selector of step.anchors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el && onScreen(el)) return el;
  }
  return null;
};

/** What this browser remembers: "skip", or the steps it has seen (so a step added later still shows, alone). */
const remembered = (): "skip" | Set<StepId> => {
  try {
    const raw = localStorage.getItem(TOUR_KEY);
    if (raw === "skip") return "skip";
    const seen: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(seen) ? (seen as StepId[]) : []);
  } catch {
    // No storage (private mode) or a value it can't read: the tour would show on every visit, so it doesn't.
    return "skip";
  }
};

const remember = (value: "skip" | readonly StepId[]) => {
  try {
    const before = remembered();
    const seen = value === "skip" || before === "skip" ? "skip" : [...new Set([...before, ...value])];
    localStorage.setItem(TOUR_KEY, seen === "skip" ? "skip" : JSON.stringify(seen));
  } catch {
    // Without storage there's nothing to keep.
  }
};

interface Shown {
  step: TourStep;
  anchor: HTMLElement;
}

/**
 * The one-time tour for a visitor with nothing connected (web.md, "Visitor, nothing connected"): a card beside each
 * thing it names (Call a round, Agents compete here, Talk to it), with Skip on every step. It starts on Markets; a step
 * whose thing isn't on this screen waits for a visit where it is. Skip or Escape ends it for good; a click elsewhere
 * puts it away, keeping the steps not yet shown for next time; connecting anything ends it, since it's for someone
 * with nothing yet.
 */
export function FirstRunTour() {
  const hydrated = useHydrated();
  const { restoring, all } = useConnections();
  const { panelOpen, testAccountOpen, paletteOpen } = useShell();
  const [steps, setSteps] = useState<Shown[] | null>(null);
  const [index, setIndex] = useState(0);
  // The card takes focus itself, not its first button: nobody asked for the tour, so Skip isn't lit up on arrival.
  const popup = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const visitor = hydrated && !restoring && all.length === 0;

  // biome-ignore lint/correctness/useExhaustiveDependencies: each page arrived at looks again for the first step's thing
  useEffect(() => {
    if (!visitor || steps !== null) return;
    let looks = 0;
    const timer = window.setInterval(() => {
      looks += 1;
      const memory = remembered();
      const first = memory !== "skip" && anchorOf(STEPS[0]);
      if (!first && memory !== "skip" && looks < LOOKS) return;
      window.clearInterval(timer);
      if (memory === "skip") return setSteps([]);
      if (!first) return;
      setSteps(
        STEPS.flatMap((step) => {
          const anchor = memory.has(step.id) ? null : anchorOf(step);
          return anchor ? [{ step, anchor }] : [];
        }),
      );
    }, LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [visitor, steps, pathname]);

  const current = steps?.[index] ?? null;
  // Out of the way while the panel, a modal or search is up, and gone once its page is left (what it points at left
  // with it; the steps not yet seen show on a later visit).
  const open =
    current?.anchor.isConnected === true && visitor && !panelOpen && !testAccountOpen && !paletteOpen;

  // The thing a step names wears a ring while the step is open.
  useEffect(() => {
    if (!open || !current) return;
    current.anchor.setAttribute("data-tour-active", "");
    current.anchor.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return () => current.anchor.removeAttribute("data-tour-active");
  }, [open, current]);

  if (!steps || !current) return null;
  const last = index === steps.length - 1;
  const copy = TOUR.steps[current.step.id];
  const shownSoFar = steps.slice(0, index + 1).map((s) => s.step.id);
  const finish = (value: "skip" | readonly StepId[]) => {
    remember(value);
    setSteps([]);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next, details) => {
        if (next) return;
        finish(details.reason === "escape-key" ? "skip" : shownSoFar);
      }}
    >
      <Popover.Portal>
        <Popover.Positioner
          anchor={current.anchor}
          side="bottom"
          align="center"
          sideOffset={12}
          collisionPadding={16}
          className="z-(--z-dropdown)"
        >
          <Popover.Popup
            ref={popup}
            initialFocus={popup}
            className="dropdown flex w-[min(320px,calc(100vw-32px))] flex-col gap-3 p-4 outline-none"
          >
            {steps.length > 1 ? (
              <span className="text-body-4 text-neutral2 tabular-nums">
                {TOUR.count(index + 1, steps.length)}
              </span>
            ) : null}
            <div className="flex flex-col gap-1">
              <Popover.Title className="text-subheading-2 text-neutral1">{copy.title}</Popover.Title>
              <Popover.Description className="text-body-3 text-neutral2">{copy.body}</Popover.Description>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <Button emphasis="tertiary" size="small" onClick={() => finish("skip")}>
                {TOUR.skip}
              </Button>
              <Button
                variant="branded"
                size="small"
                onClick={() => (last ? finish(shownSoFar) : setIndex(index + 1))}
              >
                {last ? TOUR.done : TOUR.next}
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
