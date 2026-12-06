/**
 * Real agent decisions, copied from the production database (table `decisions`, `model_calls`) and the agents'
 * Hedera topics on 6 Dec 2026. The docs quote them as recorded; nothing here is invented or rounded.
 */

const HASHSCAN = "https://hashscan.io/testnet";

/** House Guardian (liquidation guardian), decision #1: its first repay, the record before the transaction. */
export const GUARDIAN_FIRST_REPAY = {
  agent: "House Guardian",
  kind: "Liquidation guardian",
  title: "Repaid part of the loan",
  when: "6 Dec 2026, 02:53 UTC",
  why: "Health is 1.55, below your 1.60 trigger, and HBAR fell 1.80% in the last hour. Repaying $0.06 in USDC brings health to 1.75 without using HBAR.",
  checks: [
    { name: "health vs your trigger", value: "1.55", limit: "< 1.60", pass: true },
    { name: "per action", value: "$0.06", limit: "$0.25", pass: true },
    { name: "budget left", value: "$0.06", limit: "$1.00", pass: true },
    { name: "your USDC · allowed", value: "$3.74 · $1.00", limit: "$0.06", pass: true },
    { name: "agent HBAR for fees", value: "2.50 HBAR", limit: "≥ 0.6 HBAR", pass: true },
  ],
  feeds: ["chainlink:HBAR/USD 0.05031574"],
  thinking: "decide · gpt-6.2-sol (high) · 522 in + 337 out tokens · 4.9 s · $0.004414",
  topic: "0.0.11755525",
  seq: 1,
  execution: 2,
  hash: "0x288f547602d10667c169f1e6136dd6dd2ee26a8aa2a9823aa68e3916cfe92878",
  links: [
    {
      label: "The repay transaction",
      href: `${HASHSCAN}/transaction/0x199690d06a700bf30a8ddfb9e1eb2ec5cf5183043a976b46ad9b1f4966f19ad2`,
    },
    { label: "The agent's account 0.0.11755523", href: `${HASHSCAN}/account/0.0.11755523` },
  ],
};

/** House Ladder (order manager), decision #1: it held, and said why. */
export const LADDER_HOLD = {
  agent: "House Ladder",
  kind: "Order manager",
  title: "Held the buy",
  when: "6 Dec 2026, 01:52 UTC",
  why: "Hold the buy: HBAR fell 3.34% in the last hour, the pool is 1% below Chainlink, and there’s no fresh headline to explain the move.",
  feeds: ["chainlink:HBAR/USD 0.05134651", "pool:0x80A50F…1860 0.05083299"],
  thinking: "decide · gpt-6.2-sol · $0.002066",
  topic: "0.0.11754946",
  seq: 1,
  hash: "0xa0c306b478fe643d89b901b66f0b19dff3c9f50cfc28fb8034354fa01ae6903f",
  links: [{ label: "The agent's account 0.0.11754945", href: `${HASHSCAN}/account/0.0.11754945` }],
};
