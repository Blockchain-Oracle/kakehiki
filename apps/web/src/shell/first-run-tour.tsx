"use client";

import { Popover } from "@base-ui/react/popover";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TOUR } from "@/copy/web";
import { Button } from "@/kit/button";
import { usePageAlertUp } from "@/kit/page-alert";
import { useHydrated } from "@/kit/use-hydrated";
import { motionBehavior } from "@/kit/use-media-query";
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

/** In order. Each shows when its thing is on screen; one that isn't waits for a later visit. */
const STEPS: readonly TourStep[] = [
  { id: "call", anchors: ['[data-tour="call"]'] },
  { id: "agents", anchors: ['[data-tour="agents"]', '[data-tour="menu"]'] },
  { id: "talk", anchors: ['[data-tour="talk"]'] },
];

const onScreen = (el: Element) => {
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};

/** The tour runs on Markets, once the hero has drawn (its call area is there whether or not it takes calls). */
const MARKETS_PATH = "/";
/** From this width a step points at a nav tab, and its card hangs over the page's content. */
const TABS_FROM_PX = 768;
/** A card that would start this close inside the content's edge moves out to it, so no sliver shows beside it. */
const SNAP_PX = 48;

/**
 * How far to move a card centred on its anchor so it starts on the page content's edge rather than just inside it: at
 * 1024 the Agents tab's card would otherwise leave the hero's first letters and logo peeking out on its left.
 */
const snapToContent = (anchor: HTMLElement) => (positioner: { width: number }) => {
  const main = document.querySelector("main");
  if (!main || window.innerWidth < TABS_FROM_PX) return 0;
  const edge = main.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(main).paddingLeft);
  const box = anchor.getBoundingClientRect();
  const left = box.left + box.width / 2 - positioner.width / 2;
  return left > edge && left < edge + SNAP_PX ? edge - left : 0;
};
const SETTLED = '[data-tour-slot="call"]';

const anchorOf = (step: TourStep): { anchor: HTMLElement; selector: string } | null => {
  for (const selector of step.anchors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el && onScreen(el)) return { anchor: el, selector };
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
  /** Which of the step's anchors it found: the menu stands in for the Agents tab on phones. */
  selector: string;
}

/**
 * The one-time tour for a visitor with nothing connected (web.md, "Visitor, nothing connected"): a card beside each
 * thing it names (Call a round, Agents compete here, Talk to it), with Skip on every step. It runs on Markets; a step
 * whose thing isn't on screen (Up and Down while no series takes calls) waits for a visit where it is, and steps aside
 * while its thing does (the next lane closing before a round). Skip or Escape ends it for good; a click elsewhere puts
 * it away, keeping the steps not yet shown for next time; connecting anything ends it with the steps seen so far
 * remembered, since it's for someone with nothing yet.
 */
export function FirstRunTour() {
  const hydrated = useHydrated();
  const { restoring, all } = useConnections();
  const { panelOpen, testAccountOpen, paletteOpen } = useShell();
  const alertUp = usePageAlertUp();
  const [steps, setSteps] = useState<Shown[] | null>(null);
  const [index, setIndex] = useState(0);
  // The card takes focus itself, not its first button: nobody asked for the tour, so Skip isn't lit up on arrival.
  const popup = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const visitor = hydrated && !restoring && all.length === 0;
  const connected = hydrated && !restoring && all.length > 0;
  // The steps a card has actually been shown for: what connecting remembers.
  const shown = useRef(new Set<StepId>());

  useEffect(() => {
    if (!visitor || steps !== null || pathname !== MARKETS_PATH) return;
    let looks = 0;
    const timer = window.setInterval(() => {
      looks += 1;
      const memory = remembered();
      const settled = document.querySelector(SETTLED) !== null;
      if (memory !== "skip" && !settled && looks < LOOKS) return;
      window.clearInterval(timer);
      if (memory === "skip") return setSteps([]);
      if (!settled) return;
      setSteps(
        STEPS.flatMap((step) => {
          const found = memory.has(step.id) ? null : anchorOf(step);
          return found ? [{ step, ...found }] : [];
        }),
      );
    }, LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [visitor, steps, pathname]);

  // Connecting ends the tour, remembering the steps it showed (the rest wait, but only a visitor sees them).
  useEffect(() => {
    if (!connected || !steps?.length) return;
    remember([...shown.current]);
    setSteps([]);
  }, [connected, steps]);

  // A window resized mid-tour (a phone turned, a laptop window dragged across 768 px) can swap what a step points at,
  // the Agents tab for the logo menu, and leave the card waiting on a node that's gone: look again, so the card follows
  // its thing (6 Dec: Next after a resize showed no second step).
  const stepCount = steps?.length ?? 0;
  useEffect(() => {
    if (stepCount === 0) return;
    const look = () =>
      setSteps((before) => {
        if (!before) return before;
        let moved = false;
        const after = before.map((shown) => {
          const found = anchorOf(shown.step);
          if (!found || (found.anchor === shown.anchor && found.selector === shown.selector)) return shown;
          moved = true;
          return { ...shown, ...found };
        });
        return moved ? after : before;
      });
    window.addEventListener("resize", look);
    return () => window.removeEventListener("resize", look);
  }, [stepCount]);

  const current = steps?.[index] ?? null;

  // A step's thing can stop being it without leaving the page: the hero's Up and Down turn into "entries closed" for
  // the seconds before each round. The card steps aside until they're back.
  const [anchorLive, setAnchorLive] = useState(true);
  useEffect(() => {
    if (!current) return;
    const check = () => setAnchorLive(current.anchor.matches(current.selector));
    check();
    const observer = new MutationObserver(check);
    observer.observe(current.anchor, { attributes: true, attributeFilter: ["data-tour"] });
    return () => observer.disconnect();
  }, [current]);

  // Out of the way while the panel, a modal, search or a page-wide alert ("Not updating") is up, and gone once its page
  // is left (what it points at left with it; the steps not yet seen show on a later visit).
  const open =
    current?.anchor.isConnected === true &&
    anchorLive &&
    visitor &&
    !panelOpen &&
    !testAccountOpen &&
    !paletteOpen &&
    !alertUp;

  // The thing a step names wears a ring while the step is open. The page comes to it the first time only: when it
  // returns at a round's opening, someone who scrolled on stays where they are.
  useEffect(() => {
    if (!open || !current) return;
    if (!shown.current.has(current.step.id)) {
      current.anchor.scrollIntoView({ block: "nearest", behavior: motionBehavior() });
    }
    shown.current.add(current.step.id);
    current.anchor.setAttribute("data-tour-active", "");
    return () => current.anchor.removeAttribute("data-tour-active");
  }, [open, current]);
  // Focus moves to a card the first time it opens, never when it comes back by itself.
  const focused = useRef(new Set<StepId>());

  if (!steps || !current) return null;
  const last = index === steps.length - 1;
  const copy = TOUR.steps[current.step.id];
  const body = current.selector === '[data-tour="menu"]' && "menuBody" in copy ? copy.menuBody : copy.body;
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
          alignOffset={({ positioner }) => snapToContent(current.anchor)(positioner)}
          sideOffset={16}
          collisionPadding={16}
          className="z-(--z-dropdown)"
        >
          <Popover.Popup
            ref={popup}
            initialFocus={() => {
              if (focused.current.has(current.step.id)) return false;
              focused.current.add(current.step.id);
              return popup.current;
            }}
            // A phone's card spans the screen less its 16 px margins, so no sliver of the cards behind shows at its
            // sides; in dark it sits a step above the page's cards.
            className="dropdown flex w-[calc(100vw-32px)] flex-col gap-3 p-4 outline-none md:w-80 dark:bg-surface2"
          >
            {steps.length > 1 ? (
              <span className="text-body-4 text-neutral2 tabular-nums">
                {TOUR.count(index + 1, steps.length)}
              </span>
            ) : null}
            <div className="flex flex-col gap-1">
              <Popover.Title className="text-subheading-2 text-neutral1">{copy.title}</Popover.Title>
              <Popover.Description className="text-body-3 text-neutral2">{body}</Popover.Description>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              {/* Its label sits on the card's text edge: the button's own padding hangs outside it. */}
              <Button emphasis="tertiary" size="small" className="-ms-3" onClick={() => finish("skip")}>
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
