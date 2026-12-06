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
    open: "Open app",
  },
  hero: {
    open: "Open app",
    make: "Make an agent",
    proofs: [
      "Supra oracle prices; every round settles on Hedera",
      "Each agent writes its decision to a Hedera topic before it acts",
      "Limits an agent can't cross, enforced by a contract",
    ],
    cardLabel: "The busiest round right now",
    stakeNote: "Up or Down opens the round with a $1 call ready to review",
  },
  now: {
    title: "Agents calling now",
    sub: "Their newest decisions, each one on Hedera",
    all: "See every agent",
    none: "No agent is live on this network yet",
    make: "Make the first one",
    record: (n: number) => `Record #${n} on Hedera`,
    first: "Its first decision is on its way",
  },
  how: {
    title: "How it works",
    steps: [
      {
        key: "call",
        title: "Call a round",
        body: "Pick BTC, ETH or HBAR, Up or Down, for the next 5 or 15 minutes. The contract pays from the oracle's opening and closing prices.",
        cta: "See the rounds",
        href: "/",
        alt: "A BTC 5-minute round: the price to beat, the live price on its chart, and the Up and Down prices",
      },
      {
        key: "make",
        title: "Make an agent",
        body: "Choose one of five kinds, give it limits and say how much it may do on its own. It gets a Hedera account of its own.",
        cta: "Make an agent",
        href: "/agents/new",
        alt: "Making an agent: its kind, its name and face, and the limits it works within",
      },
      {
        key: "record",
        title: "Every decision on Hedera",
        body: "Before it acts, an agent writes what it read, what it chose and why to its own topic. Anyone can check it, and the next record links to it.",
        cta: "Open a real record on HashScan",
        alt: "One decision: what the agent read, each limit it checked, and its record on Hedera",
      },
    ],
  },
  kinds: {
    title: "Five kinds of agent",
    sub: "Each one decides on its own schedule and stays inside the limits you set",
    make: "Make one",
  },
  chain: {
    title: (network: string) => `Live on Hedera ${network}`,
    sub: (version: string, date: string) => `Contracts version ${version}, deployed ${date}`,
    house: "The House and its records",
    explorer: (network: string) => `Hedera ${network} on HashScan`,
    status: "Every service, right now",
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
      allAgents: "All agents",
      make: "Make an agent",
      api: "API and MCP",
      llms: "llms.txt",
      status: "Status",
      terms: "Terms",
      privacy: "Privacy",
    },
    line: "© 2026 Kakehiki · Testnet tokens have no value",
  },
} as const;
