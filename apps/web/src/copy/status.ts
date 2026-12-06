import type { ServiceId, ServiceState } from "@/server/status";

/** The Status page's words: each service, what it does, and what it being down means for someone using Kakehiki. */
export const STATUS = {
  title: "Status",
  description: "Whether each part of Kakehiki is running right now, read from what each one last did.",
  heading: "Status",
  loading: "Reading each service…",
  sub: (network: string) => `Each part of Kakehiki on ${network}, judged by when it last did its job.`,
  summary: {
    ok: "Everything is running",
    issues: (n: number) => (n === 1 ? "1 part needs attention" : `${n} parts need attention`),
    unknown: (n: number) =>
      n === 1 ? "1 part can't be read right now" : `${n} parts can't be read right now`,
  },
  notLive: (network: string) => `${network} isn't open yet: its market parts say Not running until it is.`,
  checked: (time: string) => `Checked at ${time} · refreshes every 10 s`,
  state: {
    ok: "Running",
    slow: "Slow",
    down: "Down",
    off: "Not running",
    unknown: "Unknown",
  } satisfies Record<ServiceState, string>,
  legendLabel: "What each state means",
  legend: {
    ok: "did its job on time",
    slow: "later than its usual rhythm",
    down: "well past it",
    off: "switched off on this network",
    unknown: "couldn't be read",
  } satisfies Record<ServiceState, string>,
  unread: "Its record couldn't be read just now",
  ago: {
    now: "just now",
    s: (n: number) => `${n} s ago`,
    m: (n: number) => `${n} min ago`,
    h: (n: number) => `${n} h ago`,
    d: (n: number) => `${n} d ago`,
  },
  service: {
    prices: {
      name: "Prices",
      does: "Supra oracle prices for BTC, ETH and HBAR, every second",
      last: (ago: string) => `Newest price ${ago}`,
      never: "No price yet",
      down: "Rounds stop taking calls until prices are fresh again. Calls already placed settle from the oracle's own record.",
      off: "Prices start once this network's market opens.",
    },
    house: {
      name: "House",
      does: "The vault, its limits and the next rounds' prices, every 5 s",
      last: (ago: string) => `Last update ${ago}`,
      never: "No update yet",
      down: "New calls wait. Calls already placed are safe on chain.",
      off: "The House opens with this network's market.",
    },
    settlement: {
      name: "Settlement",
      does: "Pays each round once its closing price is final",
      last: (ago: string) => `Last round paid ${ago}`,
      never: "No round paid yet",
      down: "Payouts are late, not lost: each round settles from its recorded prices, and one with no price refunds every call.",
      off: "Rounds settle once this network's market opens.",
    },
    archive: {
      name: "Price archive",
      does: "Keeps each round's opening price with its signed proof, on Hedera",
      last: (ago: string) => `Last proof kept ${ago}`,
      never: "No proof kept yet",
      down: "Proofs for new rounds wait. The House still records each price on chain.",
      off: "Proofs are kept once this network's rounds start.",
    },
    agents: {
      name: "Agents",
      does: "Wakes each live agent every minute to decide",
      last: (ago: string) => `Last check ${ago}`,
      never: "No check yet",
      down: "Agents don't decide or act while it's down. Nothing they hold moves.",
      off: "No agent is live here right now. Make one, or turn one back on, from Agents.",
    },
    funder: {
      name: "Test accounts",
      does: "Funds a new test account with test HBAR and USDC",
      last: (ago: string) => `Last stock check ${ago}`,
      never: "No stock check yet",
      down: "New test accounts wait. Connect a wallet to try Kakehiki meanwhile.",
      off: "Test accounts are off. Connect a wallet to try Kakehiki.",
    },
    push: {
      name: "Notifications",
      does: "Sends your agents' asks and results to your devices",
      last: (ago: string) => `Last sent ${ago}`,
      never: "Nothing sent yet",
      down: "Asks still show in the app. Nothing is sent to your devices while it's down.",
      off: "Notifications are off on this site. Asks still show in the app.",
    },
    api: {
      name: "App and API",
      does: "This site and its public API",
      down: "Pages are slow to read their data. Try again in a moment.",
    },
    mcp: {
      name: "MCP server",
      does: "Lets your own AI agent read rounds and draft calls",
      down: "AI agents using MCP can't reach Kakehiki. The app itself works.",
    },
  } satisfies Record<
    ServiceId,
    { name: string; does: string; down: string; off?: string; last?: (ago: string) => string; never?: string }
  >,
  facts: {
    assets: (n: number) => `${n} assets`,
    otherNet: (network: string, ago: string) => `${network} ${ago}`,
    overdue: (n: number) =>
      n === 0 ? "No round waiting" : n === 1 ? "1 round waiting to settle" : `${n} rounds waiting to settle`,
    live: (n: number) => (n === 1 ? "1 live agent" : `${n} live agents`),
    grantsLeft: (n: number) =>
      n === 1 ? "Stock for 1 more test account" : `Stock for ${n} more test accounts`,
    readMs: (ms: number) => `Read in ${ms} ms`,
    version: (v: string) => `Version ${v}`,
  },
} as const;
