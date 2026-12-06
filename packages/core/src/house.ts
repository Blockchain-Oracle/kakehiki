import type { EntityId } from "./ids";
import type { Network } from "./networks";

/**
 * The House agent's rules (A9, A10, D49): how it measures σ, widens its spread and holds new risk as its balance
 * falls, keeps its own HBAR float, and, on testnet, keeps our pool at the oracle. The contracts bound every lever
 * (`RoundBook.MIN_SIGMA_BPS`…`MAX_SIGMA_BPS`, `BASE_SPREAD`…`MAX_SPREAD`, `BASE_SKEW`…`MAX_SKEW`, `MAX_TILT`); these
 * decide where inside the bounds.
 * Every choice is written to the House's HCS topic before it acts.
 */
/** The House agent's name: the seed of its face wherever it appears (its fills, its page, the ledger). */
export const HOUSE_AGENT_NAME = "House";

export const HOUSE_RULES = {
  /** How often the House looks at σ, its spread, its hold and its float. */
  everyS: 60,
  sigma: {
    /** σ is the standard deviation of the oracle's log returns over this window, annualised (the deploy's method). */
    windowS: 3_600,
    sampleS: 10,
    /** Fewer returns than this (50 minutes of the window) and σ stays as it is. */
    minSamples: 300,
    /** σ changes on chain only when the measure is this far from it (relative), */
    changeBps: 1_500,
    /** and at most once per asset in this long. */
    minIntervalS: 300,
  },
  /**
   * The spread follows what the House has lost of its principal (NAV against principal). Each step's spread is the
   * WAD fraction added to the fair price; the last step is `MAX_SPREAD`.
   */
  spreadSteps: [
    { lossBps: 0, spread: 0.025 },
    { lossBps: 500, spread: 0.04 },
    { lossBps: 1_000, spread: 0.06 },
    { lossBps: 1_500, spread: 0.08 },
    { lossBps: 2_000, spread: 0.1 },
  ],
  /**
   * The skew ceiling (what a side pays on top at its full exposure cap) follows the same loss of principal, from
   * `BASE_SKEW` to `MAX_SKEW`; each step's value is a WAD fraction in whole millionths, as the contract keeps it.
   */
  skewSteps: [
    { lossBps: 0, skew: 0.05 },
    { lossBps: 500, skew: 0.06 },
    { lossBps: 1_000, skew: 0.075 },
    { lossBps: 1_500, skew: 0.09 },
    { lossBps: 2_000, skew: 0.1 },
  ],
  /**
   * One step steeper on an asset whose entries in the last hour leaned this far to one side (by stake), over at
   * least this many entries: a crowd on one side is the risk the skew prices. Once steeper it stays so until the lean
   * falls under `releaseShare` or the hour holds fewer than `releaseEntries` entries, so an hour hovering at the edge
   * doesn't flip the ceiling back and forth (and pay for each flip).
   */
  oneSided: { windowS: 3_600, minEntries: 6, share: 0.75, releaseShare: 0.65, releaseEntries: 3 },
  /**
   * The next lane's tie tilt per series (D38): what a tie is worth to Up at the oracle's price, the feed's half step
   * and σ (`quote.ts` `tieTilt`), within `RoundBook.MAX_TILT`. It follows σ and the price level, so the House resets
   * it when the computed value is this far (WAD) from the chain's, from a price no older than `oracleMaxAgeS`.
   */
  tilt: { changeWad: 0.0025, oracleMaxAgeS: 10 },
  /**
   * An asset whose oracle is this far from a fresh Chainlink is in a fast market, where the oracle's lag costs the
   * House most (spike.md #19): its spread goes one step wider.
   */
  fastMarketBps: 100,
  hold: {
    /** Hold new risk at this loss of principal (the vault's own floor stops it at 30%), */
    lossBps: 2_500,
    /** or this fall in NAV within 24 h (the vault's own breaker is 20%), */
    drawdown24hBps: 1_500,
    /** and take risk again only once back under these. */
    resumeLossBps: 2_000,
    resumeDrawdown24hBps: 1_000,
  },
  float: {
    /** The House swaps USDC for HBAR when its float falls under this, */
    lowHbar: 25,
    /** up to this, */
    targetHbar: 50,
    /** and holds new risk when it is under this and can't refill: without HBAR it can't record prices or pay. */
    criticalHbar: 5,
    /** The least it accepts for its USDC, against the oracle's HBAR price. */
    slippageBps: 100,
  },
  /**
   * The least a gas-paid trade (a float swap or a pool trade) may move, in dollars. One costs ≈ $0.075 in gas
   * (≈ 900,000 gas on SaucerSwap's router, measured 5 Dec) once the router holds a standing allowance. Under this it
   * would buy less than about five times its own cost: swaps of $0.03–0.06 lost 0.5–1.2 HBAR each, net of their gas
   * (House topic 0.0.11736078, 03:11–03:46 UTC), and drained the float they were meant to refill.
   */
  minTradeUsd: 0.4,
  pool: {
    /** Testnet only (A10): how often the House compares our pool with the oracle. */
    everyS: 30,
    /** It trades the pool back to the oracle when it is this far off, */
    driftBps: 30,
    /**
     * and at this drift whatever the trade is worth, while a job is waiting: Smart DCA and the order vault refuse to
     * swap while the pool is 2% off Chainlink's price (`pool-oracle-gap`), and say so to the House. Outside traders
     * route through our pool too (two accounts swapped 10 times in 3 hours on 6 Dec), and trading each of their small
     * moves back cost 1.57 HBAR of gas to move about $0.04, so without a waiting job a trade must be worth its gas.
     */
    jobsGuardBps: 100,
    /** How long a job's refused swap counts as waiting: Smart DCA retries for 10 minutes after a buy is due. */
    jobsWaitS: 600,
    /** and moves its position when the oracle is within this of an edge of the range. */
    edgeBps: 300,
    /** The new range: this far either side of the oracle (D48). */
    rangeBps: 1_500,
    /** A pool trade or a range move uses an oracle price no older than this; with an older one it waits. */
    oracleMaxAgeS: 10,
  },
} as const;

/**
 * The accounts we run, per network (public ids only): the House agent with its decision topic, and every account of
 * ours that can send money, so the House ledger can tell a counterparty we funded from an outside one (R52, D28).
 * Test accounts our server makes are ours too; the ledger reads those from the database.
 */
export const OUR_ACCOUNTS: Record<
  Network,
  { house: EntityId | null; houseTopic: EntityId | null; all: readonly EntityId[] }
> = {
  testnet: {
    house: "0.0.11736076",
    houseTopic: "0.0.11736078",
    // The operator (deploys, the test-account funder), the House, the archiver, the S01 trader, the first agent and
    // the agents role (it pays for new agents and owns the House's News traders, so their calls count as ours).
    all: ["0.0.6257546", "0.0.11736076", "0.0.11736080", "0.0.11737744", "0.0.11738081", "0.0.11753481"],
  },
  // Set when Mainnet is deployed (S09).
  mainnet: { house: null, houseTopic: null, all: [] },
};
