/**
 * The money actions the shared flow carries (flows/00-shared-money-flow.md), each with the object it locks: while an
 * action is open, a second one on the same object waits ("Checking your last send"). Sending and Keep my work both
 * move an account's funds, so they share one lock.
 */
export const MONEY_ACTIONS = {
  "allow-usdc": "usdc-association",
  "spending-limit": "spending-limit",
  send: "funds",
  "keep-my-work": "funds",
} as const;

export type MoneyAction = keyof typeof MONEY_ACTIONS;

export const MONEY_ACTION_NAMES = Object.keys(MONEY_ACTIONS) as [MoneyAction, ...MoneyAction[]];

/** Who an action is written down for. */
export const ACTION_ACTORS = ["person", "test_account"] as const;
export type ActionActor = (typeof ACTION_ACTORS)[number];
