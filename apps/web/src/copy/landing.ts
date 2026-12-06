/**
 * The landing's words (`/welcome`, surfaces/house-pages.md "Landing"): one line for what Kakehiki is, the live round,
 * the agents deciding right now, how it works in three steps, the five kinds, and where it runs on Hedera.
 * The hero line and sub-line come from BRAND, the one home for them.
 */
export const LANDING = {
  title: "Kakehiki · Crypto rounds and AI agents on Hedera",
  nav: {
    label: "Kakehiki",
    how: "How it works",
    demo: "Demo",
    agents: "Agents",
    status: "Status",
    docs: "Docs",
    open: "Open app",
  },
  hero: {
    open: "Open app",
    make: "Create an agent",
    proofs: [
      "Supra oracle prices; every round settles on Hedera",
      "Limits an agent can't cross, enforced by a contract",
    ],
    cardLabel: "The busiest round right now",
    /** Under the card's Up and Down: which round they call. */
    forRound: (window: string) => `Up or Down calls the next round, ${window}`,
    forLive: "Up or Down calls this round while it's live",
    stakeNote: "No wallet needed: a free test account makes the call",
  },
  now: {
    title: "Agents calling now",
    sub: "Their newest decisions, each one on Hedera",
    all: "See every agent",
    none: "No agent is live on this network yet",
    make: "Create the first one",
    record: (n: number) => `Record #${n} on Hedera`,
    first: "Its first decision is on its way",
  },
  how: {
    title: "How it works",
    steps: [
      {
        key: "call",
        title: "Call a round",
        body: "Pick BTC, ETH or HBAR, Up or Down, for 5 or 15 minutes; the contract pays from the oracle's prices.",
        cta: "See the rounds",
        href: "/",
        alt: "The ticket for a BTC 5-minute round: Up and Down with their prices and chances, the amount, and what you get if you're right",
      },
      {
        key: "make",
        title: "Create an agent",
        body: "Pick one of five kinds and its limits; it gets its own Hedera account.",
        cta: "Create an agent",
        href: "/agents/new",
        alt: "Creating an agent: its face, name and bio, and how it should think",
      },
      {
        key: "record",
        title: "Every decision on Hedera",
        body: "Before it acts, an agent logs its reasons to its own Hedera topic, where anyone can check them.",
        cta: "Open a real record on HashScan",
        alt: "A decision's proof: its record on Hedera, its hash, and Verify saying it matches",
      },
    ],
  },
  kinds: {
    title: "Five kinds of agent",
    sub: "Each one decides on its own schedule and stays inside the limits you set",
    make: "Create one",
  },
  chain: {
    title: (network: string) => `Live on Hedera ${network}`,
    sub: (version: string, date: string) => `Contracts ${version}, deployed ${date}`,
    house: "The House and its records",
    explorer: (network: string) => `Hedera ${network} on HashScan`,
    status: "Status",
  },
  footer: {
    label: "Kakehiki",
    product: "Product",
    agents: "Agents",
    developers: "Developers",
    legal: "Legal",
    links: {
      markets: "Markets",
      borrow: "Borrow",
      treasury: "Treasury",
      house: "House",
      demo: "Demo",
      pitch: "Pitch",
      allAgents: "All agents",
      make: "Create an agent",
      docs: "Docs",
      api: "API and MCP",
      llms: "llms.txt",
      status: "Status",
      terms: "Terms",
      privacy: "Privacy",
    },
    line: "© 2026 Kakehiki · Testnet tokens have no value",
  },
} as const;
