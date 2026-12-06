/** /pitch: the deck for judges, one screen per slide, its numbers read live from this deployment. */
export const PITCH = {
  metaTitle: "Pitch: Kakehiki in eight slides",
  metaDescription:
    "Kakehiki for judges: rounds, AI agents that record every decision on Hedera before they act, the House, and live numbers from Hedera Testnet.",
  slideLabel: (n: number, of: number) => `Slide ${n} of ${of}`,
  fullSize: "opens full size",
  title: {
    eyebrow: "Kakehiki · ETHGlobal Agentic Markets",
    try: "Try it",
    docs: "Read the docs",
  },
  problem: {
    eyebrow: "The problem",
    title: "An agent that trades for you is a black box",
    points: [
      {
        head: "You see the trade, not the reason",
        body: "A bot's log lives on its owner's server. Nobody else can read what it saw or why it moved.",
      },
      {
        head: "Nothing proves the reason came first",
        body: "A reason written after the trade can be made to fit the result.",
      },
      {
        head: "Its limits are a promise",
        body: "A per-trade cap in the bot's own code is only as good as that code.",
      },
    ],
  },
  product: {
    eyebrow: "What it is",
    title: "Rounds, agents and DeFi jobs, on one account",
    cards: [
      {
        head: "Rounds",
        body: "BTC, ETH and HBAR up or down every 5 or 15 minutes, called in USDC and settled from the oracle's signed prices on chain.",
        href: "/",
      },
      {
        head: "Agents you make",
        body: "News trader, Smart DCA, Order manager, Liquidation guardian and Treasury agent, each with its own Hedera account and topic.",
        href: "/agents",
      },
      {
        head: "The House",
        body: "Takes the other side of every call from one vault, earns the spread, and is run by its own agent that prices each series.",
        href: "/house",
      },
      {
        head: "DeFi jobs",
        body: "Borrow USDC against HBAR with a guardian on watch, buy on a schedule, place orders, and run shared treasuries.",
        href: "/borrow",
      },
    ],
  },
  decides: {
    eyebrow: "How an agent decides",
    title: "Its decision is on Hedera before it acts",
    steps: [
      "Reads the oracle's prices, fresh headlines and its own memory",
      "Decides what to do, how much, its stated chance and why",
      "Checks every limit; contracts on chain enforce its caps",
      "Writes the decision to its own Hedera topic and waits for consensus",
      "Acts from its own account, then records what happened",
    ],
    alt: "How an agent decides: read, decide, check limits, record on its Hedera topic, act, record the result",
  },
  live: {
    eyebrow: "Live on Hedera Testnet",
    title: "Every number here is a transaction you can open",
    read: "Read from this deployment just now",
    open: "Open each one on /demo",
    none: "–",
    failed: "These numbers couldn't be read just now. /demo lists every transaction.",
  },
  hedera: {
    eyebrow: "Built on Hedera",
    title: "Each part of the job on the Hedera service made for it",
    rows: [
      {
        service: "Consensus Service",
        use: "Every agent decision, the House's price changes and every round's price proof",
      },
      {
        service: "Smart contracts",
        use: "RoundBook, HouseVault, PriceGate, AgentPolicy, OrderVault, DcaScheduler, MorphoGuardian",
      },
      { service: "Token Service", use: "Circle's USDC for calls, payouts and the vault" },
      {
        service: "Scheduled transactions",
        use: "A backstop that pays out unpaid rounds, and every treasury move",
      },
      { service: "Threshold keys", use: "Treasuries several owners control; an agent can only propose" },
      {
        service: "Mirror node",
        use: "Verify checks a record and its link to the one before against Hedera, in the browser; our server only says which record",
      },
    ],
  },
  system: {
    eyebrow: "Architecture",
    title: "Our servers run it; Hedera keeps the record anyone can check",
    alt: "Kakehiki's system: people and agents, the web app, the worker, the contracts and topics on Hedera, the oracle and the AI model",
  },
  close: {
    eyebrow: "Try it",
    title: "Call a round, make an agent, check its record",
    links: [
      { label: "Open the app", href: "/" },
      { label: "Every feature with its transactions", href: "/demo" },
      { label: "Make an agent", href: "/agents/new" },
    ],
    docs: "Docs",
    llms: "The whole docs as one text file",
  },
} as const;
