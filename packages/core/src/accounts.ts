/**
 * People's accounts: the test account a visitor gets with no wallet (D6) and the spending limit every account gives
 * the Kakehiki vault (D33). Numbers here are read by the web app, the API and the worker's funder alike.
 */

/**
 * The test account (testnet only), sized from what our test stock can sustain (acceptance S02, decision 15). Hedera's
 * faucet gives 100 test HBAR per destination account a day and Circle's 20 test USDC per address every 2 hours, so a
 * day's stock funds about ten accounts. Fees measured on the v3 contracts (S01 #15): joining a round costs about
 * 0.4 HBAR and opening one about 0.7, the USDC association and the spending approval about 1.1 each, so 10 HBAR
 * covers the setup and about fifteen calls, and 3 USDC ten calls at the $0.30 minimum.
 */
export const TEST_ACCOUNT = {
  /** What a new test account gets, in whole HBAR and USDC. */
  grant: { hbar: 10, usdc: 3 },
  /** "Get test funds": once a day per account. */
  /** One a day per account; a wallet Kakehiki didn't make is also capped per address. */
  topUp: { hbar: 5, usdc: 2, everyH: 24, perIpPerDay: 3 },
  /** New test accounts per IP address in a rolling day; a judge code lifts this limit only (never a shared account). */
  perIpPerDay: 3,
  /** The funder counts itself out while it holds less than this many grants, and warns us below `warnGrants`. */
  reserveGrants: 1,
  warnGrants: 5,
  /** The account's memo on HashScan. */
  memo: "kakehiki test account",
  /** How long the page waits for the funder before it says so (the funder claims a request within a second). */
  createTimeoutS: 60,
} as const;

/**
 * The spending limit: the USDC the Kakehiki vault may pull when this account calls a round (D33). Asked on the first
 * trade with $20 chosen; changed or revoked from the account panel.
 */
export const SPENDING_LIMIT = {
  defaultUsd: 20,
  presetsUsd: [5, 20, 100],
  /** The most a custom limit can be: a typo stays a typo, not a blank cheque. */
  maxUsd: 10_000,
} as const;

/**
 * HBAR an account needs for network fees before an action is offered (`no-hbar-fees`): one association or approval
 * plus a call, from S01's measured fees, rounded up.
 */
export const MIN_FEE_HBAR = 2;

/** HBAR has 8 decimals (tinybars). */
export const HBAR_DECIMALS = 8;

/**
 * Where a connected wallet gets test money itself (research/03 §6): Hedera's web faucet (100 test HBAR per account a
 * day) and Circle's (20 test USDC every 2 hours). Both ask the person to prove they're human, so the page links out.
 */
export const TEST_FAUCETS = {
  hbar: "https://portal.hedera.com/faucet",
  usdc: "https://faucet.circle.com",
} as const;
