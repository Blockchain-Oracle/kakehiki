/**
 * Every word for Smart DCA and the Order manager (flows/defi-jobs.md §1–2): their Create agent steps, what the owner
 * signs at publish, and their tabs on the agent's home. Amounts in the owner's terms; who enforces each limit named.
 */

const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;
const mul = (x: number) => `${x.toFixed(x % 1 === 0 ? 0 : 2).replace(/0$/, "")}×`;

export const DCA_COPY = {
  inputs: {
    base: "Base buy",
    baseHint:
      "Each period it buys about this much HBAR with your USDC: more when HBAR is under its 7-day average, less when it's over",
    period: "How often",
    periods: { hourly: "Every hour", daily: "Every day", weekly: "Every week" } as Record<string, string>,
    at: "At (UTC)",
    firstBuy: (when: string) => `First buy ${when} UTC`,
    sources: "News it reads",
    sourcesHint: "HBAR headlines from these sources go into each buy decision",
  },
  limits: {
    range: "Size range",
    rangeHint: (lo: string, hi: string) =>
      `Each buy is ${lo} to ${hi} · the scheduler refuses anything outside`,
    smallest: "Smallest",
    largest: "Largest",
    floor: "Skip below",
    floorHint: "A buy smaller than this isn't worth its fee: it skips that period and says why",
    rule: "How it sizes",
    ruleLines: (base: string, under: string, over: string, minMul: string) => [
      `At its 7-day average: 1× = ${base}`,
      `4% under the average: 1.24× = ${under}`,
      `9% over the average: ${minMul} minimum = ${over}`,
      "A volatile last day takes 20% off",
    ],
    floorOver: "Your floor is above the largest buy: every period would skip",
  },
  budget: {
    total: "Plan budget",
    totalHint: "The most the plan buys in all; it stops on its own when that's used",
    spender: "DcaScheduler, for this plan's buys",
    deposit: "HBAR for its Hedera backstop",
    depositValue: (hbar: string, reserve: string) =>
      `${hbar} HBAR deposit · each period's backstop run reserves ${reserve} HBAR and keeps only the gas it used · the rest comes back when the plan stops`,
    open: "Opening the plan",
    openValue: "About 3 HBAR in network fees: it books the plan's first Hedera schedule",
    canItems: [
      "Buy HBAR with your USDC once a period, sized within your range, paid straight to your wallet",
      "Skip a period and say why",
    ],
    neverItems: [
      "Buy outside your size range or past your budget",
      "Swap at worse than Chainlink's price less 1%",
      "Send your USDC or HBAR anywhere else",
    ],
    backstop:
      "If the agent misses a period, a Hedera schedule buys the base size 10 minutes after it was due, with no server involved.",
  },
  test: {
    buy: (usd: string, m: string) => `Buy ${usd} of HBAR (${m} base)`,
    skip: "Skip this period",
    rule: (action: string, m: string, usd: string) => `The rule says ${action} ${m} (${usd})`,
    stats: (avg: string, off: string, vol: string) =>
      `7-day average ${avg} · HBAR ${off} · volatility ${vol}`,
    outcome: { buy: "Would buy", skip: "Would skip" },
  },
  home: {
    tab: "Buys",
    rules: (base: string, period: string, at: string, lo: string, hi: string, left: string) =>
      `Buys HBAR with ${base} USDC ${period.toLowerCase()}${at} · size ${lo}–${hi} by price and volatility · ${left} budget left`,
    nextIn: "Next buy in",
    due: "Due now",
    expected: (usd: string, why: string) => `Expected size ${usd} (${why})`,
    noPlan: "Its plan isn't on Hedera yet: sign it to start",
    stopped: "The plan has stopped on Hedera",
    bought: (hbar: string, usd: string, m: string) => `Bought ${hbar} HBAR for ${usd} · ${m} base`,
    byBackstop: "by the Hedera backstop",
    skipped: "Skipped",
    budget: (spent: string, left: string, n: number) =>
      `${spent} bought in ${n} buy${n === 1 ? "" : "s"} · ${left} left`,
    deposit: (hbar: string, runs: number) =>
      `Backstop deposit ${hbar} HBAR · about ${runs} more run${runs === 1 ? "" : "s"}`,
    depositLow: "The deposit is nearly used: the plan stops when it can't book the next backstop",
    addGas: "Add 10 HBAR",
    stop: "Stop the plan",
    stopConfirm:
      "Stops all buys, deletes the booked backstop and returns its deposit to you. Its records stay on Hedera.",
    empty: "No buys yet · the first is due at the time above",
    venue: { testnet: "our test pool", mainnet: "SaucerSwap" } as Record<string, string>,
    wouldSkip: (why: string) => `Would skip at today's price (${why})`,
    why: "why",
    opened: "Plan opened on Hedera, its first backstop booked",
    gasAdded: (hbar: string) => `Added ${hbar} HBAR to the backstop deposit`,
    backstopFailed: "The Hedera backstop couldn't buy this period · nothing was spent",
    stoppedRow: (why: string, hbar: string) => `Plan stopped · ${why} · ${hbar} HBAR back to you`,
    stopReasons: {
      owner: "stopped by you",
      "budget-used": "its budget is used",
      "pull-failed": "it couldn't draw your USDC (limit or balance)",
      "gas-deposit-used": "its backstop deposit ran out",
      "schedule-failed": "Hedera wouldn't book its next backstop",
    } as Record<string, string>,
    skipReasons: {
      "dca-under-floor": "the rule's size was under your floor",
      "pool-oracle-gap": "the pool was too far from Chainlink's price",
      "budget-left": "too little budget left",
    } as Record<string, string>,
    gasUsed: (hbar: string) => `${hbar} HBAR of backstop gas used this week`,
    stats: { spent: "Bought", left: "Budget left", buys: "Buys", deposit: "Backstop deposit" },
    gap: (bps: string) => `Pool ${bps} from Chainlink's price`,
    held: "Buys wait while the pool is more than 2% from Chainlink's price",
    addGasTitle: "Add 10 HBAR to the backstop deposit",
    addGasBody:
      "Each period's backstop run keeps only the gas it used; the rest comes back when the plan stops.",
    stopTitle: "Stop the plan",
    history: "This week",
    overview: {
      cost: (p: string) => `Its average cost ${p}`,
      average: (p: string) => `7-day average ${p}`,
      none: "No buys yet: its measure starts with its first",
      hbar: "HBAR bought",
      decisions: "Decisions",
    },
  },
} as const;

export const ORDERS_COPY = {
  inputs: {
    sides: "Orders it keeps",
    side: { buy: "Buy under the price", sell: "Sell over the price" } as Record<string, string>,
    buyBelow: "Buy this far under HBAR's price",
    sellAbove: "Sell this far over HBAR's price",
    distance: (bps: number, price: string) => `${pct(bps)} · ${price} at today's price`,
    moveAfter: "Move an order after the price drifts",
    moveAfterHint: (bps: number) => `${pct(bps)} from where it was set: cancel and place again, two records`,
    venue: "Venue",
    vault: "Order vault",
    vaultLine:
      "Our contract: funds sit in it until an order fills or is cancelled; fills at the order's price or better",
    saucer: "SaucerSwap",
    saucerOff: { testnet: "No order book on testnet", mainnet: "Arrives with mainnet" } as Record<
      string,
      string
    >,
    sources: "News it reads",
    sourcesHint: "HBAR headlines from these sources go into each decision to place or move",
  },
  limits: {
    size: "Each order",
    sizeHint: "The most one order holds · the vault refuses a bigger one (your grant)",
    ends: "Grant ends",
    open: "Orders at once",
    openValue: "One per side · two at most",
  },
  budget: {
    usdc: "USDC for buy orders",
    usdcHint: "A buy order takes its USDC into the vault when placed; a cancel returns it",
    hbar: "HBAR for sell orders",
    hbarHint: "Left on the vault for its sells; you can take it back any time",
    spender: "The order vault, for this agent's buy orders",
    grant: "Your grant",
    grantValue: (size: string, ends: string) => `Orders up to ${size} each · ${ends}`,
    hbarValue: (hbar: string) => `${hbar} HBAR left on the vault for sells`,
    canItems: [
      "Place, move and cancel one buy and one sell order for you, within your grant",
      "Use the HBAR you left for sells, and your USDC for buys",
    ],
    neverItems: [
      "Place an order bigger than your grant, or after it ends",
      "Fill at worse than the order's price",
      "Send your USDC or HBAR anywhere but back to you",
    ],
  },
  test: {
    place: (side: string, usd: string, at: string, off: string) =>
      `${side === "buy" ? "Buy" : "Sell"} ${usd} at ${at} (${off} ${side === "buy" ? "under" : "over"})`,
    widened: (bps: number) => `Widened by ${pct(bps)} for this hour`,
    hold: "Hold its orders for now",
    outcome: { go: "Would place", hold: "Would hold" },
  },
  home: {
    tab: "Orders",
    rules: (sides: string, size: string, buy: string, sell: string, move: string) =>
      `Keeps ${sides} of up to ${size} · buys ${buy} under, sells ${sell} over HBAR's price · moves after a ${move} drift`,
    resting: (side: string, amount: string, at: string, off: string) =>
      `${side === "buy" ? "Buy" : "Sell"} ${amount} at ${at} · ${off} ${side === "buy" ? "below" : "above"}`,
    moved: (from: string, to: string, why: string) => `Moved from ${from} to ${to} · ${why}`,
    partFilled: (done: string, of: string) => `Filled ${done} of ${of}`,
    filled: (at: string, got: string) => `Filled at ${at} or better · got ${got}`,
    cancelledBy: (who: string) => `Cancelled by ${who}`,
    held: "Held for safety · the pool is too far from Chainlink's price",
    filledBeforeMove: "Filled before the move · new order not placed",
    cancel: "Cancel",
    cancelRest: "Cancel rest",
    you: "you",
    empty: "No orders yet · it places them on its next wake",
    noGrant: "Its grant isn't on the vault yet: sign it to start",
    credit: (hbar: string) => `${hbar} HBAR left on the vault for sells`,
    withdraw: "Take it back",
    grant: (size: string, ends: string) => `Orders up to ${size} each · ${ends}`,
    noEnd: "no end",
    endsOn: (day: string) => `ends ${day}`,
    grantEnded: "Its grant has ended: it can't place new orders",
    movedFrom: (from: string) => `Moved here from ${from}`,
    expired: "Expired",
    by: { agent: (name: string) => name, you: "you", anyone: "anyone, after it expired" },
    gap: (bps: string) => `Pool ${bps} from Chainlink's price`,
    heldAll: "Fills wait while the pool is more than 2% from Chainlink's price",
    open: "Open",
    closed: "This week",
    withdrawTitle: "Take your HBAR back",
    withdrawBody: (hbar: string) =>
      `${hbar} HBAR comes back to your wallet. Its sell orders already placed keep theirs; it can't place new sells until you leave more.`,
    overview: {
      fill: (p: string) => `Its average fill ${p}`,
      placed: (p: string) => `price when placed ${p}`,
      none: "No fills yet: its measure starts with its first",
      volume: "Filled",
      hbar: "HBAR moved",
      filled: "Orders filled",
    },
    cancelTitle: "Cancel this order",
    cancelBody:
      "What's left of it comes straight back to your wallet. The agent may place a new one on its next wake.",
    columns: { order: "Order", filled: "Filled", venue: "Venue", by: "Placed by", age: "Age" },
    vault: "Order vault",
    portfolio: "Orders",
    portfolioEmpty: "No open orders",
  },
} as const;

export const JOB_PUBLISH = {
  smart_dca: {
    allowance: "Your USDC limit for its buys",
    policy: "Your plan on Hedera, with its backstop deposit",
  },
  order_manager: {
    allowance: "Your USDC limit for its buy orders",
    policy: "Your grant on the order vault",
    hbar: "HBAR for its sells",
  },
  connectOwner: (owner: string) => `Connect ${owner} to sign its plan`,
} as const;

export const fmt = { pct, mul };
