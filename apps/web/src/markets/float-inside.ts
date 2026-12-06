"use client";

import { type RefObject, useLayoutEffect } from "react";

/** Room kept between a chart's floating label and the chart's edge, px. */
const EDGE = 4;

/**
 * Keeps a chart's floating label (a face's tooltip, the hover readout) whole inside its chart, measured before paint:
 * centred on `x` where it fits, pushed in from either edge where it doesn't. Given `above`, its bottom sits there, or
 * its top at `below` when the chart has no room above. The label carries no `left`/`top` of its own in its style.
 */
export function useFloatInside(
  label: RefObject<HTMLElement | null>,
  box: RefObject<HTMLElement | null>,
  at: { x: number; above?: number; below?: number } | null,
) {
  useLayoutEffect(() => {
    const el = label.current;
    const wrap = box.current;
    if (!el || !wrap || !at) return;
    const width = el.offsetWidth;
    const left = Math.min(Math.max(at.x - width / 2, EDGE), Math.max(wrap.clientWidth - width - EDGE, EDGE));
    el.style.left = `${left}px`;
    if (at.above !== undefined) {
      const height = el.offsetHeight;
      el.style.top = `${at.above - height >= 0 ? at.above - height : (at.below ?? at.above)}px`;
    }
  });
}
