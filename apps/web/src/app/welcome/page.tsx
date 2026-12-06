import { currentDeployment, NETWORK_CONFIG, NETWORK_NAMES, type Network } from "@kakehiki/core";
import { Check, Landmark, ListOrdered, Newspaper, Repeat, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { CLOCK_COOKIE, parseZone } from "@/clock/clock";
import { ClockZoneProvider } from "@/clock/use-clock";
import { Logo } from "@/components/brand/Logo";
import { KIND } from "@/copy/agents";
import { BRAND } from "@/copy/brand";
import { LANDING } from "@/copy/landing";
import { HOUSE } from "@/copy/web";
import { ButtonLink } from "@/kit/button";
import { HashscanLink } from "@/kit/hashscan-link";
import { AgentsNow } from "@/landing/agents-now";
import { LandingNav } from "@/landing/landing-nav";
import { LiveCard } from "@/landing/live-card";
import { HeroSkeleton } from "@/markets/hero-card";
import { type LiveAgent, readLiveAgents } from "@/server/agents";
import { type Board, readBoard } from "@/server/market";
import { NETWORK_COOKIE, parseNetwork } from "@/settings/device";
import { hashscanContract } from "@/wallet/sign";

export const metadata: Metadata = {
  title: LANDING.title,
  description: BRAND.subheadline,
};

/** The five kinds, each with its sign; a card opens the maker on that kind. */
const KIND_ICONS = {
  news_trader: Newspaper,
  smart_dca: Repeat,
  order_manager: ListOrdered,
  liquidation_guardian: ShieldCheck,
  treasury: Landmark,
} as const;

const CONTRACTS = ["RoundBook", "HouseVault", "PriceGate", "AgentPolicy", "LivePricing"] as const;

/**
 * The landing (surfaces/house-pages.md "Landing"): what Kakehiki is in one line beside the busiest live round, the
 * agents deciding right now, how it works in three steps, the five kinds, the contracts on Hedera, and the footer.
 */
export default function WelcomePage() {
  return (
    <>
      <LandingNav />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-20 px-4 pt-10 pb-16 sm:px-6 lg:gap-28 lg:pt-16">
        <Suspense fallback={<LandingSkeleton />}>
          <LandingLoader />
        </Suspense>
        <HowItWorks />
        <Kinds />
      </main>
      <ChainAndFooter />
    </>
  );
}

async function LandingLoader() {
  const jar = await cookies();
  const net = parseNetwork(jar.get(NETWORK_COOKIE)?.value);
  // The round and the agents are this second's: they read the clock, so they wait for the request.
  await connection();
  const [board, agents] = await Promise.all([
    readBoard(net).catch((error: unknown) => {
      // The card still draws: the board reads itself again in the browser and says so if it can't.
      console.error("board read failed", error);
      return null as Board | null;
    }),
    readLiveAgents(net, 6).catch((error: unknown) => {
      console.error("live agents read failed", error);
      return [] as LiveAgent[];
    }),
  ]);
  return (
    <ClockZoneProvider zone={parseZone(jar.get(CLOCK_COOKIE)?.value)}>
      <Hero card={<LiveCard initial={board} />} />
      <AgentsNow rows={agents} nowMs={Date.now()} />
    </ClockZoneProvider>
  );
}

function Hero({ card }: { card: ReactNode }) {
  return (
    <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-16">
      <div className="flex flex-col gap-6">
        <h1 className="text-balance text-heading-1 text-neutral1 max-sm:text-heading-2">{BRAND.headline}</h1>
        <p className="max-w-[620px] text-pretty text-body-1 text-neutral2">{BRAND.subheadline}</p>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href="/" variant="branded" size="large">
            {LANDING.hero.open}
          </ButtonLink>
          <ButtonLink href="/agents/new" emphasis="secondary" size="large">
            {LANDING.hero.make}
          </ButtonLink>
        </div>
        <ul className="flex flex-col gap-2">
          {LANDING.hero.proofs.map((p) => (
            <li key={p} className="flex items-start gap-2 text-body-3 text-neutral2">
              <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
              {p}
            </li>
          ))}
        </ul>
      </div>
      <section aria-label={LANDING.hero.cardLabel}>{card}</section>
    </section>
  );
}

function LandingSkeleton() {
  return (
    <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-16">
      <div className="flex flex-col gap-6">
        <h1 className="text-balance text-heading-1 text-neutral1 max-sm:text-heading-2">{BRAND.headline}</h1>
        <p className="max-w-[620px] text-body-1 text-neutral2">{BRAND.subheadline}</p>
      </div>
      <HeroSkeleton />
    </section>
  );
}

/** Three steps, each with a real screenshot of that screen in the visitor's theme. */
function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="flex scroll-mt-24 flex-col gap-10 lg:gap-16">
      <h2 id="how-title" className="text-heading-3 text-neutral1">
        {LANDING.how.title}
      </h2>
      {LANDING.how.steps.map((step, i) => (
        <div
          key={step.key}
          className="grid items-center gap-6 lg:grid-cols-2 lg:gap-12 lg:[&:nth-of-type(even)>figure]:order-first"
        >
          <div className="flex flex-col gap-3">
            <span className="text-body-3 text-neutral2 tabular-nums">0{i + 1}</span>
            <h3 className="text-heading-3 text-neutral1">{step.title}</h3>
            <p className="max-w-[480px] text-body-1 text-neutral2">{step.body}</p>
            <div>
              {step.key === "record" ? (
                <RecordLink label={step.cta} />
              ) : (
                <ButtonLink href={step.href ?? "/"} emphasis="secondary" size="medium">
                  {step.cta}
                </ButtonLink>
              )}
            </div>
          </div>
          <figure className="overflow-hidden rounded-20 border border-surface3 bg-surface2">
            {/* biome-ignore lint/performance/noImgElement: fixed screenshots, already sized and compressed */}
            <img
              src={`/landing/${step.key}-light.webp`}
              alt={step.alt}
              width={1440}
              height={900}
              loading="lazy"
              className="block h-auto w-full dark:hidden"
            />
            {/* biome-ignore lint/performance/noImgElement: fixed screenshots, already sized and compressed */}
            <img
              src={`/landing/${step.key}-dark.webp`}
              alt={step.alt}
              width={1440}
              height={900}
              loading="lazy"
              className="hidden h-auto w-full dark:block"
            />
          </figure>
        </div>
      ))}
    </section>
  );
}

/**
 * A real decision on Hedera to open: House Guardian's first repay on Testnet (decision #1 on topic 0.0.11755525), a
 * record that acted, checked five limits and was on the topic before its transaction.
 */
const SAMPLE_RECORD = `${NETWORK_CONFIG.testnet.hashscanUrl}/topic/0.0.11755525/message/1`;

function RecordLink({ label }: { label: string }) {
  return (
    <HashscanLink href={SAMPLE_RECORD} className="text-button-3">
      {label}
    </HashscanLink>
  );
}

function Kinds() {
  return (
    <section aria-labelledby="kinds-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 id="kinds-title" className="text-heading-3 text-neutral1">
          {LANDING.kinds.title}
        </h2>
        <p className="text-body-2 text-neutral2">{LANDING.kinds.sub}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {(Object.keys(KIND_ICONS) as (keyof typeof KIND_ICONS)[]).map((kind) => {
          const Icon = KIND_ICONS[kind];
          return (
            <li key={kind}>
              <Link
                href={`/agents/new?kind=${kind}`}
                className="flex h-full flex-col gap-3 rounded-20 border border-surface3 p-5 transition-colors hover:bg-surface2"
              >
                <span className="flex size-10 items-center justify-center rounded-12 bg-accent2 text-accent1-ink">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span className="text-subheading-2 text-neutral1">{KIND[kind].name}</span>
                <span className="text-body-3 text-neutral2">{KIND[kind].line}</span>
                <span className="mt-auto text-button-3 text-accent1-ink">{LANDING.kinds.make}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The contracts per network with their HashScan pages, then the footer. Static: deployments ship with the build. */
function ChainAndFooter() {
  const nets = (["mainnet", "testnet"] as const satisfies readonly Network[]).filter((n) =>
    currentDeployment(n),
  );
  const wide = nets.length === 1;
  return (
    <>
      <section
        aria-labelledby="chain-title"
        className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 pb-20 sm:px-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="chain-title" className="text-heading-3 text-neutral1">
            {LANDING.chain.title(nets.map((n) => NETWORK_NAMES[n]).join(" and "))}
          </h2>
          <div className="flex flex-wrap gap-4 text-button-3">
            <Link href="/house" className="text-accent1-ink hover:underline">
              {LANDING.chain.house}
            </Link>
            <Link href="/status" className="text-accent1-ink hover:underline">
              {LANDING.chain.status}
            </Link>
          </div>
        </div>
        {/* One network fills the row, its contracts side by side; two sit next to each other as lists. */}
        <div className={wide ? "grid gap-4" : "grid gap-4 md:grid-cols-2"}>
          {nets.map((net) => {
            const d = currentDeployment(net);
            if (!d) return null;
            return (
              <div key={net} className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-subheading-2 text-neutral1">{NETWORK_NAMES[net]}</span>
                  <span className="text-body-4 text-neutral2">
                    {LANDING.chain.sub(
                      d.version,
                      new Date(d.deployedAt).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        timeZone: "UTC",
                      }),
                    )}
                  </span>
                </div>
                <dl className={wide ? "grid gap-x-6 sm:grid-cols-2 lg:grid-cols-5" : "flex flex-col"}>
                  {CONTRACTS.map((name) => (
                    <div
                      key={name}
                      className={
                        wide
                          ? "flex flex-col gap-0.5 border-t border-surface3 py-2 text-body-3"
                          : "flex items-center justify-between gap-3 border-t border-surface3 py-2 text-body-3 first:border-t-0"
                      }
                    >
                      <dt className="text-neutral2">{HOUSE.contracts.names[name]}</dt>
                      <dd>
                        <HashscanLink
                          href={hashscanContract(net, d.contracts[name].id)}
                          className="font-mono"
                        >
                          {d.contracts[name].id}
                        </HashscanLink>
                      </dd>
                    </div>
                  ))}
                </dl>
                <HashscanLink href={`${NETWORK_CONFIG[net].hashscanUrl}`} className="text-body-4">
                  {LANDING.chain.explorer(NETWORK_NAMES[net])}
                </HashscanLink>
              </div>
            );
          })}
        </div>
      </section>
      <Footer />
    </>
  );
}

function Footer() {
  const F = LANDING.footer;
  const columns: { title: string; links: { label: string; href: string }[] }[] = [
    {
      title: F.product,
      links: [
        { label: F.links.markets, href: "/" },
        { label: F.links.borrow, href: "/borrow" },
        { label: F.links.treasury, href: "/treasury" },
        { label: F.links.house, href: "/house" },
        { label: F.links.demo, href: "/demo" },
      ],
    },
    {
      title: F.agents,
      links: [
        { label: F.links.allAgents, href: "/agents" },
        { label: F.links.make, href: "/agents/new" },
      ],
    },
    {
      title: F.developers,
      links: [
        { label: F.links.api, href: "/status?panel=developers" },
        { label: F.links.llms, href: "/llms.txt" },
        { label: F.links.status, href: "/status" },
      ],
    },
    {
      title: F.legal,
      links: [
        { label: F.links.terms, href: "/terms" },
        { label: F.links.privacy, href: "/privacy" },
      ],
    },
  ];
  return (
    <footer className="border-surface3 border-t">
      <div className="mx-auto grid w-full max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="max-w-[320px] text-body-3 text-neutral2">{BRAND.motto}</p>
        </div>
        <nav aria-label={F.label} className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {columns.map((c) => (
            <div key={c.title} className="flex flex-col gap-3">
              <h2 className="text-body-2 text-neutral1">{c.title}</h2>
              <ul className="flex flex-col gap-2">
                {c.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="text-body-3 text-neutral2 hover:text-neutral1">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <p className="mx-auto w-full max-w-[1200px] px-4 pb-8 text-body-4 text-neutral2 sm:px-6">{F.line}</p>
    </footer>
  );
}
