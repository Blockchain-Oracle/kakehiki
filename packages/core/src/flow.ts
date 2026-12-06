/**
 * The money actions the shared flow carries (flows/00-shared-money-flow.md), each with the object it locks: while an
 * action is open, a second one on the same object waits ("Checking your last send"). Sending, Keep my work and a call
 * all spend the account's funds, so they share one lock; a sell-back and filling your own request act on a position or
 * request already open; collecting and taking a voided round's stake back both claim what the vault owes.
 */
export const MONEY_ACTIONS = {
  "allow-usdc": "usdc-association",
  "spending-limit": "spending-limit",
  send: "funds",
  "keep-my-work": "funds",
  /** Up or Down on a round: `enter` on the next lane, `requestEnter` on the live one. */
  call: "funds",
  "sell-back": "position",
  /** Fill it myself: a live request still waiting, filled with the oracle price the page captured (D37). */
  fill: "request",
  collect: "winnings",
  /** Get my stake back: a voided round's refund, before the hourly sweep (D40). */
  "stake-back": "winnings",
  /** An owner's `AgentPolicy.set` for one of their agents (its per-trade and per-day caps, assets, rounds, expiry). */
  "agent-limits": "agent-policy",
  /** An owner's `AgentPolicy.revoke`: the agent can't make a new call from the next block. */
  "agent-revoke": "agent-policy",
  /** A Smart DCA plan opened on DcaScheduler for one of the owner's agents, with its backstop deposit. */
  "dca-open": "agent-policy",
  /** HBAR added to a plan's backstop deposit. */
  "dca-gas": "agent-policy",
  /** A plan stopped by its owner: no more buys, the deposit back. */
  "dca-stop": "agent-policy",
  /** An owner's grant to an Order manager on the order vault (size per order, end). */
  "orders-grant": "agent-policy",
  /** HBAR left on the order vault for an agent's sells, or taken back. */
  "orders-hbar": "funds",
  /** An open order cancelled by its owner: what's left comes back to their wallet. */
  "order-cancel": "position",
} as const;

export type MoneyAction = keyof typeof MONEY_ACTIONS;

export const MONEY_ACTION_NAMES = Object.keys(MONEY_ACTIONS) as [MoneyAction, ...MoneyAction[]];

/** Who an action is written down for. */
export const ACTION_ACTORS = ["person", "test_account"] as const;
export type ActionActor = (typeof ACTION_ACTORS)[number];
