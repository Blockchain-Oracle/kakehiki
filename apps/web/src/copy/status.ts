import type { ServiceId, ServiceState } from "@/server/status";

/** The Status page's words: each service, what it does, and what it being down means for someone using Kakehiki. */
export const STATUS = {
  title: "Status",
  description: "Whether each part of Kakehiki is running right now, read from what each one last did.",
  heading: "Status",
  loading: "Reading each service…",
  sub: (network: string) => `Kakehiki on ${network}`,
  summary: {
    ok: "Everything is running",
    issues: (n: number) => (n === 1 ? "1 part needs attention" : `${n} parts need attention`),
    unknown: (n: number) =>
      n === 1 ? "1 part can't be read right now" : `${n} parts can't be read right now`,
    both: (issues: number, unread: number) =>
      `${issues === 1 ? "1 part needs attention" : `${issues} parts need attention`} · ${unread} can't be read`,
    stale: "Can't reach Kakehiki",
  },
  notLive: (network: string) => `${network} isn't open yet: its market parts say Not running until it is.`,
  checked: (time: string) => `Checked at ${time} · refreshes every 10 s`,
  lastChecked: (time: string) => `Last checked ${time}`,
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
    down: "well past its rhythm",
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
      does: "Supra prices for BTC, ETH and HBAR",
      last: (ago: string) => `Newest price ${ago}`,
      never: "No price yet",
      down: "New calls wait for fresh prices; calls already placed still settle.",
      off: "Prices start when this network's market opens.",
    },
    house: {
      name: "House",
      does: "The vault, its limits and round prices",
      last: (ago: string) => `Last update ${ago}`,
      never: "No update yet",
      down: "New calls wait; calls already placed are safe on chain.",
      off: "The House opens with this network's market.",
    },
    settlement: {
      name: "Settlement",
      does: "Pays each round once its price is final",
      last: (ago: string) => `Last round paid ${ago}`,
      never: "No round paid yet",
      down: "Payouts are late, not lost: every round settles from its recorded prices.",
      off: "Rounds settle once this network's market opens.",
    },
    archive: {
      name: "Price archive",
      does: "Signed opening prices, kept on Hedera",
      last: (ago: string) => `Last proof kept ${ago}`,
      never: "No proof kept yet",
      down: "New rounds' proofs wait; the House still records each price on chain.",
      off: "Proofs are kept once this network's rounds start.",
    },
    agents: {
      name: "Agents",
      does: "Wakes each live agent every minute",
      last: (ago: string) => `Last check ${ago}`,
      never: "No check yet",
      down: "Agents don't decide or act until it's back; nothing they hold moves.",
      off: "Agents run once this network's market opens.",
    },
    funder: {
      name: "Test accounts",
      does: "Gives new test accounts HBAR and USDC",
      last: (ago: string) => `Checked stock ${ago}`,
      never: "No stock check yet",
      down: "New test accounts wait until it's restocked.",
      off: "No test-account stock on this network yet.",
      testnetOnly: "Test accounts are Testnet only.",
      fix: "Connect a wallet",
    },
    push: {
      name: "Notifications",
      does: "Sends your agents' asks to your devices",
      last: (ago: string) => `Last sent ${ago}`,
      never: "Nothing sent yet",
      down: "Asks still show in the app; nothing reaches your devices until it's back.",
      off: "Notifications are off on this site; asks still show in the app.",
      offNetwork: "Notifications start once this network's market opens.",
    },
    api: {
      name: "App and API",
      does: "This site and its public API",
      down: "Pages are slow to load their data; try again in a moment.",
    },
    mcp: {
      name: "MCP server",
      does: "Lets your own AI agent draft calls",
      down: "AI agents using MCP can't reach Kakehiki; the app itself works.",
    },
  } satisfies Record<
    ServiceId,
    {
      name: string;
      does: string;
      down: string;
      off?: string;
      fix?: string;
      testnetOnly?: string;
      offNetwork?: string;
      last?: (ago: string) => string;
      never?: string;
    }
  >,
  facts: {
    otherNet: (network: string, ago: string) => `${network} ${ago}`,
    overdue: (n: number) =>
      n === 0 ? "No round waiting" : n === 1 ? "1 round waiting to settle" : `${n} rounds waiting to settle`,
    live: (n: number) => (n === 0 ? "No live agents" : n === 1 ? "1 live agent" : `${n} live agents`),
    grantsLeft: (n: number) => `Enough for ${n} more`,
    worker: (ago: string) => `Worker last ran ${ago}`,
    readMs: (ms: number) => `Read in ${ms} ms`,
    version: (v: string) => `Version ${v}`,
  },
} as const;
