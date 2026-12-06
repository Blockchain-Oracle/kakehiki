"use client";

import { NETWORK_NAMES, type Network } from "@kakehiki/core";
import { ArrowRight, Bot, ChevronRight, PlayCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { useClock } from "@/clock/use-clock";
import { DEMO } from "@/copy/demo";
import { CONNECT } from "@/copy/web";
import { clock, embedUrl, FILM, watchUrl } from "@/demo/film";
import { Button, ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { useNow } from "@/live/clock";
import { AssetLogo } from "@/markets/asset-logo";
import type { Demo, DemoRow, DemoSection, DemoTone } from "@/server/demo";
import { useDeviceSettings } from "@/settings/store";
import { useNetworkSwitch } from "@/shell/network-switch";
import { useShell } from "@/shell/shell-state";
import { useConnections } from "@/wallet/active-account";
import { chooseTestAccount } from "@/wallet/connect";
import { useTestOffer } from "@/wallet/test-offer";

/**
 * /demo: the narrated demo first, then trying it yourself, then every feature as a section with its newest real
 * transactions on Hedera, each row one thing (a decision, a job, a round, a call) carrying every transaction it made.
 * Agents' decisions and their jobs lead, as the product's one line does. Reference: a catalog page of stacked
 * sections, each a heading, one line and a full-width table (DESIGN.md, Demo).
 */
export function DemoPage({
  net,
  demo,
  nowMs,
  film,
}: {
  net: Network;
  demo: Demo | null;
  nowMs: number;
  /** The film's YouTube id when it can play in an embed; null shows the cover in its place. */
  film: string | null;
}) {
  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-3">
        <span className="text-button-3 text-accent1-ink">{DEMO.eyebrow}</span>
        <h1 className="max-w-[860px] text-heading-1 text-neutral1">{DEMO.headline}</h1>
        <p className="max-w-[760px] text-body-1 text-neutral2">{DEMO.lead}</p>
      </header>

      <Film id={film} />

      <section aria-labelledby="try-title" className="flex flex-col gap-4">
        <h2 id="try-title" className="text-heading-2 text-neutral1">
          {DEMO.tryTitle}
        </h2>
        <TryIt />
        <TryFirst newestDecision={demo?.newestDecision ?? null} />
        <span className="inline-flex items-center gap-2 text-body-3 text-neutral2">
          <span aria-hidden className="size-2 rounded-full bg-success" />
          {DEMO.network(NETWORK_NAMES[net])}
        </span>
      </section>

      <section aria-labelledby="catalog-title" className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h2 id="catalog-title" className="max-w-[760px] text-heading-2 text-neutral1">
            {DEMO.title}
          </h2>
          <p className="max-w-[720px] text-body-1 text-neutral2">{DEMO.catalogLead}</p>
        </div>
        {demo === null ? (
          <NotDeployed net={net} />
        ) : (
          <>
            {/* One scrolling row on a phone, so the first section is on the first screen; wrapped from md up. */}
            <nav
              aria-label={DEMO.jump}
              className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] max-md:[mask-image:linear-gradient(to_right,black_85%,transparent)] sm:-mx-6 sm:px-6 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden"
            >
              {demo.sections.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className="shrink-0 whitespace-nowrap rounded-full border border-surface3 px-3 py-1.5 text-button-4 text-neutral1 hover:bg-surface2"
                >
                  {DEMO.sections[s.id].title}
                  {s.total ? (
                    <span className="text-neutral2 tabular-nums"> · {s.total.toLocaleString("en-US")}</span>
                  ) : null}
                </a>
              ))}
            </nav>
            {demo.sections.map((s) => (
              <Section key={s.id} section={s} nowMs={nowMs} />
            ))}
          </>
        )}
      </section>
    </div>
  );
}

/**
 * The narrated demo, through YouTube's no-cookie player; a chapter restarts it there. Until a video anyone can embed
 * is set, the cover sits in the player's place with a line saying the film plays here.
 */
function Film({ id }: { id: string | null }) {
  const [start, setStart] = useState<number | null>(null);
  if (!id) {
    return (
      <section id="watch" aria-label={DEMO.film.title} className="scroll-mt-24">
        <div className="relative aspect-video overflow-hidden rounded-20 border border-surface3 bg-surface2">
          <Image
            src="/demo/poster.png"
            alt=""
            fill
            priority
            sizes="(min-width: 1200px) 1152px, 100vw"
            className="object-cover"
          />
          <span className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-full bg-neutral1 px-4 py-2 text-body-3 text-surface1">
            <PlayCircle aria-hidden className="size-4" />
            {DEMO.film.waiting}
          </span>
        </div>
      </section>
    );
  }
  return (
    <section id="watch" aria-label={DEMO.film.title} className="flex scroll-mt-24 flex-col gap-3">
      <div className="aspect-video overflow-hidden rounded-20 border border-surface3 bg-black">
        <iframe
          key={start ?? "top"}
          src={embedUrl(id, start)}
          title={DEMO.film.title}
          className="size-full"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {FILM.length ? (
          <span className="text-body-3 text-neutral2">{DEMO.film.length(FILM.length)}</span>
        ) : null}
        <a
          href={watchUrl(id)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-button-3 text-accent1-ink"
        >
          <PlayCircle aria-hidden className="size-4" />
          {DEMO.film.watch}
        </a>
      </div>
      {FILM.chapters.length ? (
        <nav aria-label={DEMO.film.chapters} className="flex flex-wrap gap-2">
          {FILM.chapters.map((c) => (
            <button
              key={c.at}
              type="button"
              onClick={() => setStart(c.at)}
              className="rounded-full border border-surface3 px-3 py-1.5 text-button-4 text-neutral1 hover:bg-surface2"
            >
              <span className="text-neutral2 tabular-nums">{clock(c.at)}</span> {c.title}
            </button>
          ))}
        </nav>
      ) : null}
    </section>
  );
}

/** Where a newcomer starts once they're in: a call, an agent, and a decision with its record. */
function TryFirst({ newestDecision }: { newestDecision: string | null }) {
  const links = [
    { href: "/markets/btc/5m", label: DEMO.first.call },
    { href: "/agents/new", label: DEMO.first.make },
    ...(newestDecision ? [{ href: newestDecision, label: DEMO.first.decision }] : []),
  ];
  return (
    <nav aria-label={DEMO.first.label} className="flex flex-col gap-1.5">
      <span className="text-body-4 text-neutral2">{DEMO.first.label}</span>
      <ul className="flex flex-col gap-1">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="group inline-flex items-center gap-1.5 text-body-2 text-accent1-ink hover:underline"
            >
              {l.label}
              <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Try it yourself: the test account (Testnet), or straight back into it when this browser already has one. */
function TryIt() {
  const { network } = useDeviceSettings();
  const { all } = useConnections();
  const hasTest = all.some((a) => a.source === "test");
  const testnet = network === "testnet";
  const testOffer = useTestOffer(testnet && !hasTest);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {testnet && !hasTest ? <StartTestAccount closed={testOffer.closed} /> : null}
        {testnet ? null : <ToTestnet />}
        <ButtonLink
          href="/markets"
          emphasis={testnet && !hasTest ? "secondary" : testnet ? "primary" : "secondary"}
          variant="branded"
        >
          {DEMO.open}
        </ButtonLink>
      </div>
      {testnet ? (
        hasTest ? null : (
          <p className="text-body-4 text-neutral2">{testOffer.closed ? testOffer.why : DEMO.tryHint}</p>
        )
      ) : (
        <p className="text-body-4 text-neutral2">{DEMO.tryTestnetOnly}</p>
      )}
    </div>
  );
}

function StartTestAccount({ closed }: { closed: boolean }) {
  const { setTestAccountOpen } = useShell();
  const start = () => {
    if (chooseTestAccount()) {
      toast(CONNECT.switched(CONNECT.testAccountName));
      return;
    }
    setTestAccountOpen(true);
  };
  return (
    <Button variant="branded" disabled={closed} onClick={start}>
      {DEMO.try}
    </Button>
  );
}

function ToTestnet() {
  const { requestSwitch } = useNetworkSwitch();
  return (
    <Button variant="branded" onClick={() => requestSwitch("testnet")}>
      {DEMO.toTestnet}
    </Button>
  );
}

function NotDeployed({ net }: { net: Network }) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-20 border border-surface3 p-6">
      <p className="text-body-2 text-neutral2">{DEMO.notDeployed(NETWORK_NAMES[net])}</p>
      <ToTestnet />
    </div>
  );
}

const GRID = "lg:grid-cols-[minmax(0,1fr)_120px_minmax(0,300px)]";

function Section({ section, nowMs }: { section: DemoSection; nowMs: number }) {
  const copy = DEMO.sections[section.id];
  const older = section.rows.some((r) => r.older);
  return (
    <section
      id={section.id}
      aria-labelledby={`${section.id}-title`}
      className="flex scroll-mt-24 flex-col gap-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <h3 id={`${section.id}-title`} className="text-heading-3 text-neutral1">
          {copy.title}
        </h3>
        {(section.total !== null && section.total > 0) || older ? (
          <span className="text-body-3 text-neutral2 tabular-nums">
            {[section.total ? DEMO.total(section.total) : null, older ? DEMO.older : null]
              .filter(Boolean)
              .join(" · ")}
          </span>
        ) : null}
      </div>
      <p className="max-w-[760px] text-body-2 text-neutral2">{copy.sub}</p>
      {section.on.length > 0 ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-body-4">
          {section.on.map((l) => (
            <HashscanLink key={l.href} href={l.href}>
              {l.label}
            </HashscanLink>
          ))}
        </div>
      ) : null}
      <div className="overflow-hidden rounded-20 border border-surface3">
        <div
          className={cn(
            "hidden gap-4 border-surface3 border-b bg-surface2 px-4 py-2.5 text-body-4 text-neutral2 lg:grid",
            GRID,
          )}
        >
          <span>{DEMO.cols.what}</span>
          <span>{DEMO.cols.when}</span>
          <span>{DEMO.cols.hedera}</span>
        </div>
        {section.failed ? (
          <p className="px-4 py-4 text-body-3 text-neutral2">{DEMO.failed}</p>
        ) : section.rows.length === 0 ? (
          section.id === "accounts" ? (
            <NoAccounts />
          ) : (
            <p className="px-4 py-4 text-body-3 text-neutral2">{DEMO.none}</p>
          )
        ) : (
          <ul>
            {section.rows.map((row) => (
              <Row key={row.key} row={row} nowMs={nowMs} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** No test account yet: the empty state carries the button that makes the first one. */
function NoAccounts() {
  const { network } = useDeviceSettings();
  const { all } = useConnections();
  const canStart = network === "testnet" && !all.some((a) => a.source === "test");
  const testOffer = useTestOffer(canStart);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
      <p className="text-body-3 text-neutral2">{testOffer.closed ? testOffer.why : DEMO.noneAccounts}</p>
      {canStart ? <StartTestAccount closed={testOffer.closed} /> : null}
    </div>
  );
}

const TONE: Record<Exclude<DemoTone, null>, string> = {
  up: "text-up",
  down: "text-down",
  critical: "text-critical",
};

function Row({ row, nowMs }: { row: DemoRow; nowMs: number }) {
  const clock = useClock();
  const now = useNow(nowMs);
  const parts: { key: string; node: React.ReactNode }[] = [];
  if (row.by === "person") parts.push({ key: "by", node: DEMO.row.aPerson });
  else if (row.by) parts.push({ key: "by", node: <AgentName agent={row.by} /> });
  if (row.outcome)
    parts.push({
      key: "outcome",
      node: <span className={row.outcome.tone ? TONE[row.outcome.tone] : undefined}>{row.outcome.text}</span>,
    });
  if (row.detail) parts.push({ key: "detail", node: row.detail });
  return (
    <li
      className={cn(
        "grid gap-x-4 gap-y-1.5 border-surface3 border-t px-4 py-3 first:border-t-0 lg:items-center",
        GRID,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {row.asset ? <AssetLogo asset={row.asset} className="mt-0.5 size-6" /> : null}
        <div className="flex min-w-0 flex-col gap-0.5">
          {row.open ? (
            <Link
              href={row.open}
              className="group inline-flex items-center gap-1 self-start text-body-2 text-neutral1 hover:underline"
            >
              {row.title}
              <ChevronRight
                aria-hidden
                className="size-4 shrink-0 text-neutral3 transition-transform group-hover:translate-x-0.5"
              />
            </Link>
          ) : (
            <span className="text-body-2 text-neutral1">{row.title}</span>
          )}
          {parts.length > 0 ? (
            <span className="line-clamp-2 text-body-4 text-neutral2">
              {parts.map((p, i) => (
                <Fragment key={p.key}>
                  {i > 0 ? " · " : null}
                  {p.node}
                </Fragment>
              ))}
            </span>
          ) : null}
        </div>
      </div>
      <time
        dateTime={new Date(row.atMs).toISOString()}
        title={clock.time(row.atMs)}
        className="text-body-3 text-neutral2 tabular-nums"
      >
        {clock.ago(row.atMs, now)}
      </time>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-body-3">
        {row.links.map((l) => (
          <HashscanLink key={l.href + l.label} href={l.href} quiet>
            {l.label}
          </HashscanLink>
        ))}
      </div>
    </li>
  );
}

/** An agent as a row mentions it: its face and name, opening its page when we know which agent it was. */
function AgentName({ agent }: { agent: { id: string | null; name: string } }) {
  if (!agent.id)
    return (
      <span className="inline-flex items-center gap-1 align-bottom">
        <Bot aria-hidden className="size-3.5" />
        {agent.name}
      </span>
    );
  return (
    <Link
      href={`/agents/${agent.id}`}
      className="inline-flex items-center gap-1 align-bottom text-neutral1 underline decoration-surface3 underline-offset-2 hover:decoration-neutral2"
    >
      {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
      <img src={`/api/agents/${agent.id}/picture`} alt="" className="size-4 rounded-full bg-surface2" />
      {agent.name}
    </Link>
  );
}

export function DemoSkeleton() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        <span className="h-5 w-16 animate-pulse rounded-8 bg-skeleton" />
        <span className="h-10 w-full max-w-[600px] animate-pulse rounded-12 bg-skeleton" />
        <span className="h-6 w-full max-w-[620px] animate-pulse rounded-12 bg-skeleton" />
      </div>
      <span className="aspect-video w-full animate-pulse rounded-20 bg-skeleton" />
      <span className="h-11 w-44 animate-pulse rounded-full bg-skeleton" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-3">
          <span className="h-7 w-64 animate-pulse rounded-12 bg-skeleton" />
          <span className="h-48 animate-pulse rounded-20 bg-skeleton" />
        </div>
      ))}
    </div>
  );
}
