"use client";

import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { Mark } from "@/components/brand/Logo";
import { PITCH } from "@/copy/pitch";
import { SLIDES } from "./slides";

const TOTAL = SLIDES.length;
const two = (n: number) => String(n).padStart(2, "0");

/**
 * The deck at /pitch: one 1600 × 900 design scaled to any screen (deck.css), over the app's own chrome. It carries
 * no script: the talk is the speaker's own.
 *
 * Moving is only on purpose: → ↓ Space Enter and the arrow button go on; ← ↑ go back; Home, End, 1–9 and the dots
 * jump; a swipe moves a touch screen. A click on a slide does nothing, so its links can be opened while talking.
 * F is full screen. The address keeps the slide (#3), so a reload stays where it was.
 */
export function Deck() {
  const [index, setIndex] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<number | null>(null);

  const goto = useCallback((i: number) => setIndex(Math.max(0, Math.min(TOTAL - 1, i))), []);
  const go = useCallback((by: number) => setIndex((i) => Math.max(0, Math.min(TOTAL - 1, i + by))), []);

  // The first pass reads the slide from the address; every pass after it writes it.
  const read = useRef(false);
  useEffect(() => {
    if (!read.current) {
      read.current = true;
      const n = Number(window.location.hash.slice(1));
      if (n >= 1 && n <= TOTAL && n - 1 !== index) {
        setIndex(n - 1);
        return;
      }
    }
    window.history.replaceState(null, "", `#${index + 1}`);
  }, [index]);

  // A hash typed into the address (#3) moves the deck too.
  useEffect(() => {
    const onHash = () => {
      const n = Number(window.location.hash.slice(1));
      if (n >= 1 && n <= TOTAL) goto(n - 1);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [goto]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (["arrowright", "arrowdown", " ", "enter", "pagedown"].includes(key)) {
        e.preventDefault();
        go(1);
      } else if (["arrowleft", "arrowup", "pageup", "backspace"].includes(key)) {
        e.preventDefault();
        go(-1);
      } else if (key === "home") goto(0);
      else if (key === "end") goto(TOTAL - 1);
      else if (/^[1-9]$/.test(key)) goto(Number(key) - 1);
      else if (key === "f") {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void root.current?.requestFullscreen?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, goto]);

  /** A touch screen moves with a swipe; a tap or a click never moves the deck. */
  const onPointerDown = (e: PointerEvent) => {
    press.current = e.pointerType === "touch" ? e.clientX : null;
  };
  const onPointerUp = (e: PointerEvent) => {
    const from = press.current;
    press.current = null;
    if (from === null) return;
    const moved = e.clientX - from;
    if (Math.abs(moved) > 48) go(moved < 0 ? 1 : -1);
  };

  const slide = SLIDES[index] ?? SLIDES[0];

  return (
    <div ref={root} className="kd">
      <div className="kd-canvas">
        <svg className="kd-wm" viewBox="0 0 64 64" aria-hidden="true">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 14V50" strokeWidth="2.4" />
            <path d="M44 14L20 32L44 50" strokeWidth="2.4" />
            <path d="M34 32H50" strokeWidth="1.4" strokeDasharray="2.5 3" />
          </g>
        </svg>

        <header className="kd-top">
          <div className="kd-brand">
            <Mark size={52} className="kd-brand-mark" />
            <b>{PITCH.brand}</b>
          </div>
          <div key={slide.id} className="kd-pill">
            <i />
            {slide.pill}
          </div>
        </header>

        <main className="kd-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
          {SLIDES.map((s, i) => (
            <section
              key={s.id}
              className="kd-slide"
              data-active={i === index}
              aria-hidden={i !== index}
              inert={i !== index}
            >
              <s.Body />
            </section>
          ))}
        </main>

        <footer className="kd-foot">
          <span className="kd-folio">
            {two(index + 1)} / {two(TOTAL)}
          </span>
          <nav className="kd-nav" aria-label="Slides">
            <button
              type="button"
              className="kd-step"
              aria-label={PITCH.prev}
              disabled={index === 0}
              onClick={() => go(-1)}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M14.5 6 8.5 12l6 6"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div className="kd-dots">
              {SLIDES.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={PITCH.slide(i + 1)}
                  aria-current={i === index}
                  onClick={() => goto(i)}
                />
              ))}
            </div>
            <button
              type="button"
              className="kd-step"
              aria-label={PITCH.next}
              disabled={index === TOTAL - 1}
              onClick={() => go(1)}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="m9.5 6 6 6-6 6"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </nav>
          <span className="kd-keys" data-show={index === 0}>
            {PITCH.keys}
          </span>
        </footer>
      </div>
    </div>
  );
}
