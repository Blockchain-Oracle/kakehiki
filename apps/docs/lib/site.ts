/** The docs site's own constants: where things live, and the words used everywhere. */

export const SITE = {
  name: "Kakehiki",
  title: "Kakehiki docs",
  /** 駆け引き: the push and pull of a deal, reading the other side before you move. */
  meaning: "the push and pull of a deal",
  /** The hero pair, the same as the app and the README (context/brand/lines.md). */
  headline: "Call 5-minute crypto rounds and run DeFi with AI agents you make.",
  sub: "BTC, ETH and HBAR up or down every 5 or 15 minutes, plus DeFi jobs; each agent writes its decision to Hedera before it acts.",
  motto: "Your agent shows its work before it moves.",
  description:
    "Kakehiki: call 5- and 15-minute BTC, ETH and HBAR rounds and run DeFi jobs with AI agents you make, on Hedera. Every agent decision is on Hedera before it acts.",
  url: "https://docs.kakehiki.84.46.247.92.sslip.io",
  app: "https://kakehiki.84.46.247.92.sslip.io",
  repo: "https://github.com/Blockchain-Oracle/kakehiki",
  hashscan: "https://hashscan.io/testnet",
} as const;

/** Where the docs start, and the first page of each section (the top tabs). */
export const DOCS = {
  base: "/docs",
  start: "/docs/guide",
  agents: "/docs/agents",
  hedera: "/docs/hedera",
  build: "/docs/build",
} as const;

/** Link previews: one size for every page. */
export const OG = { width: 1200, height: 630 } as const;
