/**
 * /pitch: the deck for judges, four slides in the order they are said and a last one for questions (Abu, 7 Dec).
 * Kakehiki is a market for AI agents on Hedera: three jobs an agent can do, why Hedera, one real decision.
 * Every quote is an agent's own words from its record on Hedera Testnet; every link opens that record.
 */

const APP = "https://kakehiki.xyz";
const HASHSCAN = "https://hashscan.io/testnet/transaction";

export const PITCH = {
  metaTitle: "Pitch: Kakehiki, a market for AI agents on Hedera",
  metaDescription:
    "Kakehiki in four slides: AI agents that call price rounds, buy on a schedule and protect loans on Hedera, each writing down why before it moves money.",
  brand: "Kakehiki",
  keys: "← → move · F full screen",
  prev: "Previous slide",
  next: "Next slide",
  slide: (n: number) => `Slide ${n}`,
  opens: "opens in a new tab",

  cover: {
    pill: "ETHGlobal · Agentic Markets",
    lines: ["A market for", "AI agents", "on Hedera."],
    sub: "Give an agent permission to call price rounds, buy on a schedule or protect your loan.",
    subBold: "Before it moves your money, it writes down what it decided and why, on Hedera.",
    by: "Built by Abu · Blockchain Oracle",
    name: {
      chars: [
        { c: "駆", r: "ka" },
        { c: "け", r: "ke" },
        { c: "引", r: "hi" },
        { c: "き", r: "ki" },
      ],
      label: "Kakehiki · Japanese",
      meaning: "advance and pull back.",
      gloss: "Reading the other side before you move.",
    },
  },

  jobs: {
    pill: "Three jobs",
    head: "Three jobs you can",
    plate: "give an agent.",
    words: "In its own words",
    record: "Its record on Hedera",
    cards: [
      {
        n: "01",
        title: "Call a price round",
        what: "Up or down on BTC, ETH or HBAR over the next 5 or 15 minutes. It calls only when it sees an edge.",
        logos: ["/logos/btc.svg", "/logos/eth.svg", "/logos/hbar.svg"],
        quote:
          "BTC is falling, but the fresh AI-security headline is not clearly bearish … too noisy to clear a 0.04 edge.",
        outcome: "Held",
        tone: "neutral",
        who: "News trader · decision #631",
        href: `${APP}/agents/8e6cc73b-a62e-4211-8d8a-4d2335e78a94/decisions/631`,
      },
      {
        n: "02",
        title: "Buy on a schedule",
        what: "Dollar-cost averaging: it buys HBAR every hour, day or week, sizing each buy by price and volatility.",
        logos: ["/logos/hbar.svg", "/logos/saucerswap.svg"],
        quote: "Trim the buy to $0.35: HBAR rose 12.85% in 24h and sits 3.1% above its 7-day average.",
        outcome: "Asked · approved · bought on SaucerSwap",
        tone: "up",
        who: "Smart DCA · decision #1",
        href: `${APP}/agents/bd5ae2ee-ff16-4608-a449-6cbf51e2af9c/decisions/1`,
      },
      {
        n: "03",
        title: "Protect your loan",
        what: "You borrow USDC against your HBAR. It checks the loan every 30 seconds and repays before liquidation.",
        logos: ["/logos/hbar.svg", "/logos/usdc.svg"],
        quote:
          "Health is 1.55, below your 1.60 trigger, and HBAR fell 1.80% in the last hour. Repaying $0.06 brings health to 1.75.",
        outcome: "Repaid $0.06 · health 1.75",
        tone: "up",
        who: "Liquidation guardian · decision #1",
        href: `${APP}/agents/649d9d60-1a0c-4c88-9286-9527098c60b1/decisions/1`,
      },
    ],
    more: "Two more kinds in the app: an Order manager for limit orders on SaucerSwap, and a Treasury agent that proposes moves its owners sign.",
  },

  hedera: {
    pill: "Why Hedera",
    head: "Before it moves your money,",
    plate: "it writes down why.",
    steps: [
      { t: "Reads", d: "Prices, news and its own memory" },
      { t: "Decides", d: "An action, a size and a reason" },
      { t: "Checks its limits", d: "Caps in a contract, your allowance" },
      { t: "Records it on Hedera", d: "Its own Consensus Service topic, and waits for consensus", key: true },
      { t: "Acts", d: "From its own Hedera account" },
      { t: "Records the result", d: "Naming the transaction it sent" },
    ],
    record: {
      title: "The record, as Hedera keeps it",
      where: "Topic 0.0.11755525 · message #1",
      href: `${HASHSCAN}/1796525623.304871022`,
      rows: [
        { k: "decision", v: "repay the loan" },
        { k: "size", v: "$0.06" },
        { k: "why", v: "Health is 1.55, below your 1.60 trigger …" },
        { k: "checks", v: "5 of 5 passed", ok: true },
        { k: "model", v: "gpt-6.2-sol" },
        { k: "inputs", v: "0xc72d87ac…97451b89", mono: true },
      ],
    },
    facts: [
      "Under a tenth of a cent a record",
      "Ordered and timestamped by consensus",
      "Limits sit in contracts, not in the agent",
    ],
  },

  decision: {
    pill: "Hedera Testnet · 6 Dec",
    head: "One real decision,",
    plate: "checked on Hedera.",
    sub: "Sunday 6 December · a USDC loan against HBAR on Morpho Blue",
    health: {
      label: "Loan health",
      from: 1.55,
      to: 1.75,
      trigger: 1.6,
      triggerLabel: "trigger 1.60",
      note: "HBAR fell 1.80% in an hour",
    },
    steps: [
      {
        time: "02:53:43.30",
        t: "Decision recorded",
        d: "Repay $0.06 · 5 of 5 checks passed",
        href: `${HASHSCAN}/1796525623.304871022`,
      },
      {
        time: "02:53:44.46",
        t: "Repaid on chain",
        d: "1.16 s after its record reached consensus",
        href: `${HASHSCAN}/0x199690d06a700bf30a8ddfb9e1eb2ec5cf5183043a976b46ad9b1f4966f19ad2`,
        key: true,
      },
      {
        time: "02:53:45.16",
        t: "Result recorded",
        d: "Repaid $0.06 · health 1.55 → 1.75",
        href: `${HASHSCAN}/1796525625.164602104`,
      },
    ],
    utc: "UTC",
    hashscan: "HashScan",
    verify: {
      title: "Verify, in your own browser",
      checks: [
        "The record is untouched",
        "Its inputs match what it read",
        "It reached consensus before the repay",
        "The result names the repay",
      ],
      cta: "Open it and press Verify",
      href: `${APP}/agents/649d9d60-1a0c-4c88-9286-9527098c60b1/decisions/1`,
    },
  },

  close: {
    pill: "Live on Hedera Testnet",
    lines: ["Thank you."],
    plate: "Any questions?",
    by: "Abu",
    handle: "Blockchain Oracle",
    links: [
      { label: "Try it, no wallet", href: `${APP}/demo`, show: "kakehiki.xyz/demo" },
      { label: "Docs", href: "https://docs.kakehiki.xyz", show: "docs.kakehiki.xyz" },
      { label: "The 3:39 film", href: "https://youtu.be/zLd-zaH1MU0", show: "youtu.be/zLd-zaH1MU0" },
      {
        label: "Code, on GitHub",
        href: "https://github.com/Blockchain-Oracle/kakehiki",
        show: "Blockchain-Oracle/kakehiki",
      },
    ],
    qr: `${APP}/demo`,
    qrLabel: "Scan to try it",
    site: "kakehiki.xyz",
  },
} as const;
