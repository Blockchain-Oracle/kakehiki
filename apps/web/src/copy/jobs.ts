/**
 * Every word for Smart DCA, the Order manager and the Liquidation guardian (flows/defi-jobs.md §1–3): their Create agent steps, what the owner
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

export const GUARDIAN_COPY = {
  inputs: {
    loan: "The loan it guards",
    loanLine: (hbar: string, owed: string, health: string, liq: string) =>
      `${hbar} HBAR posted · ${owed} owed · health ${health} · liquidation at HBAR ${liq}`,
    loading: "Reading your loan on the borrow market…",
    readFailed: "Couldn't read your loan just now",
    connect: "Connect the wallet that holds the loan to see it here",
    noLoan: "You don't owe anything on the borrow market yet: the guardian has nothing to guard",
    noLoanFix: "Open a loan",
    noLoanHint: "You can still make it now: it starts guarding as soon as you borrow",
    markTrigger: (h: string) => `acts under ${h}`,
    markTarget: (h: string) => `back to ${h}`,
    trigger: "Act when health falls under",
    triggerHint: (price: string) => `For your loan now, that's HBAR at ${price}`,
    triggerNoLoan: "Health is your borrowing limit over what you owe; Morpho liquidates under 1.00",
    target: "Lift it back to",
    targetHint: "Each action restores health to this, within its size per action",
    targetLow: "Lift it to at least 0.10 above the trigger",
    source: "How it protects you",
    sources: {
      repay: "Repay with my USDC",
      collateral: "Add my HBAR as collateral",
      both: "Either: whichever lifts health more",
    },
    sourceHints: {
      repay: "Lowers what you owe: what a falling HBAR can take shrinks with it",
      collateral: "Keeps your USDC: you wrap some HBAR now and it adds it to the loan only when needed",
      both: "It works out both each time and says why it picked one",
    },
    sources2: "News it reads",
    sourcesHint: "HBAR headlines from these sources go into each decision to act",
  },
  limits: {
    perAction: "Most per action",
    perActionHint:
      "One repay or top-up never moves more than this · a top-up's HBAR counted at Chainlink's price",
    rule: "What it would do",
    ruleLines: (trigger: string, target: string, per: string) => [
      `Health over ${trigger}: nothing; it checks every 30 seconds`,
      `Health under ${trigger}: it repays or tops up toward ${target}, up to ${per} each time`,
      "Health under 1.00: it acts only if that lifts health back above 1.00",
      "It writes why on Hedera before every action",
    ],
    example: (health: string, repay: string, hbar: string, target: string) =>
      `At health ${health} your loan would need ${repay} repaid or ${hbar} HBAR added to reach ${target}`,
  },
  budget: {
    total: "Guard budget",
    totalHint: "The most all its actions spend together · MorphoGuardian refuses past it",
    hbar: "HBAR to keep for top-ups",
    hbarHint: (have: string) =>
      `Wrapped to WHBAR now and kept in your wallet; it adds only this much to the loan · you have ${have} HBAR`,
    hbarOver: "More than your HBAR, after 3 kept for fees",
    spender: "MorphoGuardian, for your loan only",
    usdc: (usd: string) => `USDC · ${usd} for repays`,
    whbar: (hbar: string) => `WHBAR · ${hbar} for top-ups (wrapped from your HBAR)`,
    guard: "Your guard",
    guardValue: (trigger: string, target: string, per: string, ends: string) =>
      `Acts under ${trigger}, restores ${target}, ${per} an action · ${ends}`,
    canItems: [
      "Repay part of your loan with your USDC while health is under your trigger",
      "Add your WHBAR to the loan as collateral while health is under your trigger",
      "Write why on Hedera before each action",
    ],
    neverItems: [
      "Act while health is at or above your trigger",
      "Spend past its size per action or budget, or lift health past your target",
      "Borrow, take collateral back, or send your money anywhere else",
    ],
    revoke: "Revoke the guard on the Borrow page or the agent's home any time: it stops from the next block.",
  },
  test: {
    scenario: (price: string, health: string) => `If HBAR fell to ${price} (health ${health}), it would:`,
    repay: (usd: string, after: string) => `Repay ${usd} of your loan · health to ${after}`,
    topUp: (hbar: string, usd: string, after: string) =>
      `Add ${hbar} WHBAR (${usd}) as collateral · health to ${after}`,
    hold: "Hold",
    cantAct: "Nothing it could do within your limits",
    noLoan:
      "You don't owe anything yet, so there's nothing to test against: it starts guarding once you borrow",
    rule: (what: string) => `The rule says ${what}`,
    options: "Both ways out",
    outcome: { repay: "Would repay", top_up: "Would top up", hold: "Would hold" },
    now: (health: string, price: string) => `Now: health ${health} at HBAR ${price}`,
  },
  home: {
    tab: "Loan",
    rules: (trigger: string, target: string, how: string, per: string, left: string) =>
      `Under health ${trigger} it lifts the loan back to ${target} (${how}), up to ${per} an action · ${left} budget left`,
    readFailed: "Couldn't read the loan it guards",
    states: {
      watching: (health: string) => `Watching · health ${health} · checks every 30 seconds`,
      acting: (health: string, trigger: string) =>
        `Health ${health} is under your ${trigger} trigger · it repays or tops up within its limits`,
      liquidatable: (health: string) =>
        `Health ${health}: anyone can liquidate the loan now · it acts only if that lifts health over 1.00`,
      noLoan: "The loan owes nothing: it starts guarding as soon as you borrow",
      off: "Its guard isn't on Hedera: it can't act on the loan",
      moved: "The guard now names another agent: this one can't act",
    },
    manage: "Manage on Borrow",
    house: "House",
    reading: "Reading the loan from Morpho…",
    view: "Open on Borrow",
    noLoanCard: "No debt on the borrow market, so nothing to guard yet",
    guard: "Its guard",
    trigger: "Acts under health",
    target: "Restores to",
    perAction: "Most per action",
    budgetLeft: "Budget",
    budgetValue: (left: string, spent: string) => `${left} left · ${spent} spent`,
    actions: "Actions",
    ends: "Ends",
    noEnd: "When you revoke it",
    noEndOther: (who: string) => `When ${who} revokes it`,
    contract: "Guardian contract",
    guardTx: "Guard set on Hedera",
    budgetLow:
      "Its budget left is under one action: add budget by signing a new guard, or it can only part-fill",
    noGuard: "No guard on Hedera for this loan",
    noActions: "No repays or top-ups yet: it acts only under your trigger",
    overview: {
      hint: "Rescued",
      line: (rescued: number, n: number, trigger: string, liq: number) =>
        `${rescued} of ${n} rescue${n === 1 ? "" : "s"} restored ${trigger} · ${liq === 0 ? "no liquidations" : `${liq} liquidation${liq === 1 ? "" : "s"}`}`,
      none: "No actions yet: it acts only when health falls under its trigger",
      health: "Loan health",
      actions: "Repays and top-ups",
      spent: "Spent",
      budgetLeft: "Budget left",
      budgetOf: (left: string, total: string) => `${left} of ${total}`,
      fees: "HBAR for fees",
      feesValue: (hbar: string, rescues: number) => `${hbar} · about ${rescues} rescues`,
      decisions: "Decisions",
    },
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
  liquidation_guardian: {
    allowance: "Your USDC limit for its repays",
    policy: "Your guard on MorphoGuardian",
    hbar: "WHBAR for its top-ups, and its limit",
  },
  connectOwner: (owner: string) => `Connect ${owner} to sign its plan`,
} as const;

/** Every word for the Treasury agent's Create steps (acceptance/S06.md row 9) and its test read. */
export const TREASURY_AGENT_COPY = {
  inputs: {
    treasury: "The treasury it proposes for",
    treasuryHint: "One you hold a seat in · it never signs: the owners sign every move it proposes",
    connect: "Connect a wallet that holds a seat in a treasury to pick it here",
    loading: "Reading your treasuries…",
    readFailed: "Couldn't read your treasuries just now",
    none: "You don't hold a seat in a treasury yet",
    noneHint: "Make one with the people you share money with; then give it an agent",
    noneFix: "Make a treasury",
    hasAgent: (name: string) => `Has ${name}`,
    row: (owners: string, value: string) => `${owners} · ${value}`,
    mixNow: (share: string) => `USDC is ${share} of it now`,
    target: "Target USDC share",
    targetHint: (hbar: number) => `The rest stays in HBAR · ${hbar}% HBAR at this target`,
    drift: "Propose when it drifts by",
    driftHint: (lo: number, hi: number) => `It proposes a swap once USDC is under ${lo}% or over ${hi}%`,
    points: "points",
    sources: "News it reads",
    sourcesHint: "HBAR headlines from these sources go into each decision to propose",
  },
  limits: {
    maxMove: "Most per proposal",
    maxMoveHint: "One swap it proposes never moves more than this, at Chainlink's price",
    perDay: "Most it proposes in a day",
    perDayHint: "Its swaps waiting or executed in the last 24 hours, together",
    rule: "What it would do",
    ruleLines: (target: number, drift: number, max: string) => [
      `Every 5 minutes it reads the treasury's HBAR and USDC and Chainlink's HBAR price`,
      `USDC within ${drift} points of ${target}%: nothing`,
      `Past that: it proposes a swap toward ${target}%, up to ${max}, keeping 3 HBAR for fees`,
      "One proposal of its own waits at a time; each expires after 24 hours unsigned",
      "It writes why on Hedera before every proposal",
    ],
  },
  budget: {
    total: "Total it may propose",
    totalHint: "The most its swaps add up to, waiting or executed · it stops proposing past it",
    treasury: "Treasury",
    treasuryValue: (name: string, account: string, threshold: number, owners: number) =>
      `${name} · ${account} · ${threshold} of ${owners} owners sign`,
    proposes: "It proposes",
    proposesValue: (max: string, day: string) =>
      `Swaps between HBAR and USDC on SaucerSwap · ${max} each, ${day} a day`,
    fees: (hbar: number) =>
      `${hbar} HBAR from Kakehiki · about 2 swap proposals (2.15 HBAR each); it can't propose under 2.3`,
    canItems: [
      "Propose a swap between the treasury's HBAR and USDC when the mix drifts past your trigger",
      "Propose the swap router's USDC allowance when a USDC → HBAR swap needs it",
      "Write why on Hedera before each proposal, and what became of it after",
    ],
    neverItems: [
      "Move anything without the owners' signatures: the treasury's key is theirs",
      "Sign a proposal, or have more than one of its own waiting",
      "Send the treasury's money anywhere but back into the treasury",
    ],
    stop: "Pause or delete it on its home any time; any owner can let its proposals expire or cancel them.",
  },
  test: {
    now: (share: string, total: string, price: string) =>
      `Now: USDC is ${share} of ${total} at HBAR ${price}`,
    would: "It would",
    swapHbar: (hbar: string, usd: string, after: string) =>
      `Propose swapping ${hbar} HBAR (${usd}) for USDC · to ${after} USDC`,
    swapUsdc: (usd: string, hbar: string, after: string) =>
      `Propose swapping ${usd} of USDC for about ${hbar} HBAR · to ${after} USDC`,
    allowance: (usd: string) => `Propose the swap router's USDC allowance of ${usd} first`,
    nothing: "Propose nothing",
    outcome: { propose: "Would propose", hold: "Would hold", none: "Nothing to do" },
    notOwner: "You don't hold a seat in this treasury: pick one you do",
    checks: "What it checked",
  },
  /** Its home: the Treasury tab, the Overview headline and the Rules tab (acceptance/S06.md rows 10–11). */
  home: {
    rules: (target: number, drift: number, max: string, day: string) =>
      `It keeps USDC within ${drift} points of ${target}% by proposing swaps of up to ${max}, at most ${day} a day · the owners sign every one`,
    readFailed: "Couldn't read the treasury it proposes for",
    reading: "Reading the treasury…",
    noTreasury: "It isn't attached to a treasury",
    band: (lo: number, hi: number) => `Its band ${lo}–${hi}% USDC`,
    states: {
      inBand: (share: string) => `USDC is ${share}, inside its band: nothing to propose`,
      under: (share: string, lo: number) =>
        `USDC is ${share}, under ${lo}%: it proposes selling HBAR for USDC at its next check`,
      over: (share: string, hi: number) =>
        `USDC is ${share}, over ${hi}%: it proposes buying HBAR with USDC at its next check`,
      waiting: "Its proposal waits for the owners: it proposes nothing more until that one settles",
      noPrice: "No HBAR price just now: it waits for Chainlink's",
      empty: "The treasury holds nothing to move yet",
      detached: "The treasury no longer lists it: it proposes nothing",
    },
    checks: (every: string) => `Checks every ${every}`,
    checked: (ago: string) => `checked ${ago}`,
    open: "Open the treasury",
    proposals: "Its proposals",
    noProposals: "Nothing proposed yet",
    noProposalsBody: "It proposes only when USDC leaves its band, and writes why on Hedera before each one",
    settled: "Settled",
    caps: "What its caps have used",
    capsHint: "Its swaps waiting or executed count; one that expired or was cancelled moved nothing",
    today: "Last 24 hours",
    total: "In all",
    usedOf: (used: string, cap: string) => `${used} of ${cap}`,
    fees: "Fees",
    feesValue:
      "Each proposal's fee comes from its own HBAR; the treasury pays only for a move its owners sign, when it runs",
    treasury: "Treasury",
    ownersSign: "Owners sign",
    ownersValue: (threshold: number, n: number) => `${threshold} of ${n} · every move it proposes`,
    target: "Target USDC share",
    targetValue: (target: number, drift: number) => `${target}% ± ${drift} points`,
    keep: "HBAR kept for fees",
    keepValue: (hbar: number) => `${hbar} HBAR in the treasury, never swapped`,
    expiry: "Each proposal",
    expiryValue: "Expires after 24 hours unsigned; one of its own waits at a time",
    autonomy: "Autonomy",
    autonomyValue: "Owners sign: it only proposes, never signs",
    overview: {
      hint: "Executed",
      line: (executed: number, settled: number, pts: string) =>
        `${executed} of ${settled} settled proposal${settled === 1 ? "" : "s"} executed · drift brought back ${pts}`,
      none: "Nothing settled yet: owners sign each proposal, or let it expire",
      share: "USDC share",
      shareValue: (share: string, lo: number, hi: number) => `${share} · band ${lo}–${hi}%`,
      moved: "Moved by owners",
      proposals: "Proposals",
      decisions: "Decisions",
    },
  },
} as const;

export const fmt = { pct, mul };
