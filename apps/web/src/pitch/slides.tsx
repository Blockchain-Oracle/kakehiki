import type { ComponentType, CSSProperties, ReactNode } from "react";
import { PITCH } from "@/copy/pitch";
import { QrCode } from "@/kit/qr-code";

export interface Slide {
  id: string;
  pill: string;
  Body: ComponentType;
}

/** A staggered entrance: each piece waits its turn (`--i`) when its slide comes in. */
const at = (i: number) => ({ "--i": i }) as CSSProperties;

function Arrow() {
  return (
    <svg className="kd-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 17 17 7M8.5 7H17v8.5"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Tick() {
  return (
    <svg className="kd-tick" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="m5.5 12.5 4 4 9-9"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A link that opens in a new tab, so the deck stays where it is. */
function Out({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className} title={PITCH.opens}>
      {children}
    </a>
  );
}

/* ── 1 · A market for AI agents on Hedera ─────────────────────────────────── */

function Cover() {
  const c = PITCH.cover;
  return (
    <div className="kd-split">
      <div className="kd-copy">
        <h1 className="kd-h1 kd-in" style={at(0)}>
          <span className="kd-line">{c.lines[0]}</span>
          <span className="kd-line">
            <span className="kd-plate">{c.lines[1]}</span>
          </span>
          <span className="kd-line">{c.lines[2]}</span>
        </h1>
        <p className="kd-sub kd-in" style={at(1)}>
          {c.sub} <b>{c.subBold}</b>
        </p>
        <p className="kd-by kd-in" style={at(2)}>
          {c.by}
        </p>
      </div>
      <div className="kd-name kd-in" style={at(1)}>
        <div className="kd-name-chars" lang="ja">
          {c.name.chars.map((ch) => (
            <span key={ch.c}>
              <small>{ch.r}</small>
              {ch.c}
            </span>
          ))}
        </div>
        <div className="kd-name-card">
          <span className="kd-label">{c.name.label}</span>
          <b>{c.name.meaning}</b>
          <p>{c.name.gloss}</p>
        </div>
      </div>
    </div>
  );
}

/* ── 2 · Three jobs you can give an agent ──────────────────────────────────── */

function Jobs() {
  const j = PITCH.jobs;
  return (
    <div className="kd-stack">
      <h1 className="kd-h1 kd-h1-wide kd-in" style={at(0)}>
        <span className="kd-line">{j.head} </span>
        <span className="kd-plate">{j.plate}</span>
      </h1>
      <ul className="kd-jobs">
        {j.cards.map((card, i) => (
          <li key={card.n} className="kd-job kd-in" style={at(i + 1)}>
            <div className="kd-job-top">
              <span className="kd-job-n">{card.n}</span>
              <span className="kd-logos">
                {card.logos.map((src) => (
                  // biome-ignore lint/performance/noImgElement: small static logos inside a scaled canvas
                  <img key={src} src={src} alt="" />
                ))}
              </span>
            </div>
            <h2>{card.title}</h2>
            <p className="kd-job-what">{card.what}</p>
            <figure className="kd-quote">
              <figcaption className="kd-label">{j.words}</figcaption>
              <blockquote>“{card.quote}”</blockquote>
            </figure>
            <div className="kd-job-foot">
              <span className="kd-outcome" data-tone={card.tone}>
                {card.outcome}
              </span>
              <Out href={card.href} className="kd-link">
                {card.who}
                <Arrow />
              </Out>
            </div>
          </li>
        ))}
      </ul>
      <p className="kd-more kd-in" style={at(4)}>
        {j.more}
      </p>
    </div>
  );
}

/* ── 3 · Why Hedera: it writes down why before it moves ─────────────────── */

function Hedera() {
  const h = PITCH.hedera;
  return (
    <div className="kd-stack">
      <h1 className="kd-h1 kd-h1-wide kd-in" style={at(0)}>
        <span className="kd-line">{h.head} </span>
        <span className="kd-plate">{h.plate}</span>
      </h1>
      <div className="kd-why">
        <ol className="kd-flow">
          {h.steps.map((s, i) => (
            <li key={s.t} className="kd-in" data-key={"key" in s && s.key} style={at(i + 1)}>
              <span className="kd-flow-n">{i + 1}</span>
              <div>
                <b>{s.t}</b>
                <p>{s.d}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="kd-record kd-in" style={at(3)}>
          <div className="kd-record-head">
            <span className="kd-label">{h.record.title}</span>
            <Out href={h.record.href} className="kd-link">
              {h.record.where}
              <Arrow />
            </Out>
          </div>
          <dl>
            {h.record.rows.map((r) => (
              <div key={r.k} data-ok={"ok" in r && r.ok} data-mono={"mono" in r && r.mono}>
                <dt>{r.k}</dt>
                <dd>
                  {"ok" in r && r.ok ? <Tick /> : null}
                  {r.v}
                </dd>
              </div>
            ))}
          </dl>
          <ul className="kd-facts">
            {h.facts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ── 4 · One real decision, checked on Hedera ─────────────────────────────── */

function Decision() {
  const d = PITCH.decision;
  const span = { lo: 1.0, hi: 2.0 };
  const pos = (v: number) => `${((v - span.lo) / (span.hi - span.lo)) * 100}%`;
  return (
    <div className="kd-stack">
      <div className="kd-in" style={at(0)}>
        <h1 className="kd-h1 kd-h1-wide">
          <span className="kd-line">{d.head} </span>
          <span className="kd-plate">{d.plate}</span>
        </h1>
        <p className="kd-sub kd-sub-wide">{d.sub}</p>
      </div>
      <div className="kd-proof">
        <div className="kd-proof-main">
          <div className="kd-health kd-in" style={at(1)}>
            <div className="kd-health-head">
              <span className="kd-label">{d.health.label}</span>
              <span className="kd-health-note">{d.health.note}</span>
            </div>
            <div className="kd-health-nums">
              <b data-tone="down">{d.health.from.toFixed(2)}</b>
              <span aria-hidden="true">→</span>
              <b data-tone="up">{d.health.to.toFixed(2)}</b>
            </div>
            <div className="kd-meter">
              <span className="kd-meter-from" style={{ left: pos(d.health.from) }} />
              <span className="kd-meter-trig" style={{ left: pos(d.health.trigger) }}>
                <small>{d.health.triggerLabel}</small>
              </span>
              <span className="kd-meter-to" style={{ left: pos(d.health.to) }} />
            </div>
          </div>
          <ol className="kd-time">
            {d.steps.map((s, i) => (
              <li key={s.time} className="kd-in" data-key={"key" in s && s.key} style={at(i + 2)}>
                <span className="kd-time-at">
                  {s.time}
                  <small>{d.utc}</small>
                </span>
                <span className="kd-time-dot" aria-hidden="true" />
                <div className="kd-time-body">
                  <b>{s.t}</b>
                  <p>{s.d}</p>
                </div>
                <Out href={s.href} className="kd-link kd-time-link">
                  {d.hashscan}
                  <Arrow />
                </Out>
              </li>
            ))}
          </ol>
        </div>
        <div className="kd-verify kd-in" style={at(5)}>
          <span className="kd-label">{d.verify.title}</span>
          <ul>
            {d.verify.checks.map((c) => (
              <li key={c}>
                <Tick />
                {c}
              </li>
            ))}
          </ul>
          <Out href={d.verify.href} className="kd-cta">
            {d.verify.cta}
            <Arrow />
          </Out>
        </div>
      </div>
    </div>
  );
}

/* ── 5 · Thank you. Any questions? ───────────────────────────────────────── */

function Close() {
  const c = PITCH.close;
  return (
    <div className="kd-split kd-split-close">
      <div className="kd-copy">
        <h1 className="kd-h1 kd-in" style={at(0)}>
          <span className="kd-line">{c.lines[0]}</span>
          <span className="kd-line">
            <span className="kd-plate">{c.plate}</span>
          </span>
        </h1>
        <p className="kd-who kd-in" style={at(1)}>
          <b>{c.by}</b>
          <span>{c.handle}</span>
        </p>
        <ul className="kd-links kd-in" style={at(2)}>
          {c.links.map((l) => (
            <li key={l.href}>
              <Out href={l.href} className="kd-chip">
                <span>{l.label}</span>
                <b>{l.show}</b>
                <Arrow />
              </Out>
            </li>
          ))}
        </ul>
      </div>
      <div className="kd-qr kd-in" style={at(1)}>
        <QrCode value={c.qr} label={c.qrLabel} logo="/icon-192.png" size={320} className="kd-qr-code" />
        <span className="kd-label">{c.qrLabel}</span>
        <b>{c.site}</b>
      </div>
    </div>
  );
}

export const SLIDES: Slide[] = [
  { id: "cover", pill: PITCH.cover.pill, Body: Cover },
  { id: "jobs", pill: PITCH.jobs.pill, Body: Jobs },
  { id: "hedera", pill: PITCH.hedera.pill, Body: Hedera },
  { id: "decision", pill: PITCH.decision.pill, Body: Decision },
  { id: "close", pill: PITCH.close.pill, Body: Close },
];
