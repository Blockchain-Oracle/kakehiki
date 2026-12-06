import { z } from "zod";
import { ASSETS, type Asset } from "./assets";
import { TREASURY_AGENT, TREASURY_FLOAT } from "./treasury";

/**
 * Agents (PLAN F11–F19, flows/agents.md): every number an agent, its runner, the stepper and the board read. The
 * brain is OpenAI on Abu's key (D23): one model for the frequent check, one for the decision that commits money.
 */
export const AGENT_MODELS = {
  /** Commits money: a call, its side, its size and its stated chance. */
  decide: { id: "gpt-6.2-sol", effort: "high" },
  /** Cheap and frequent: is this headline or move worth a decision at all? */
  check: { id: "gpt-6-luna", effort: "low" },
} as const;

export type AgentModelId = (typeof AGENT_MODELS)[keyof typeof AGENT_MODELS]["id"];

/** Dollars per million tokens, standard tier under 272K input (developers.openai.com/api/docs/pricing, 6 Dec 2026). */
export const MODEL_PRICES_PER_M: Record<AgentModelId, { input: number; cached: number; output: number }> = {
  "gpt-6.2-sol": { input: 2, cached: 0.1, output: 10 },
  "gpt-6-luna": { input: 0.1, cached: 0.01, output: 0.5 },
};

/** What one model call cost, from its usage. Cached input is billed at its own rate; the rest at the input rate. */
export function modelCostUsd(
  model: AgentModelId,
  usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number },
): number {
  const p = MODEL_PRICES_PER_M[model];
  const fresh = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  return (fresh * p.input + usage.cachedInputTokens * p.cached + usage.outputTokens * p.output) / 1_000_000;
}

/** Thinking is capped (D23): per agent per UTC day, and across every agent per day (`agent-brain-budget`). */
export const THINKING_CAP_USD = { perAgentPerDay: 0.75, allAgentsPerDay: 10 } as const;

export const AGENT_KINDS = [
  "news_trader",
  "smart_dca",
  "order_manager",
  "liquidation_guardian",
  "treasury",
] as const;
export type AgentKind = (typeof AGENT_KINDS)[number];

/** Kinds the stepper offers now; each later stage adds its own (S04 DCA and orders, S05 guardian, S06 treasury). */
export const BUILT_KINDS: readonly AgentKind[] = [
  "news_trader",
  "smart_dca",
  "order_manager",
  "liquidation_guardian",
  "treasury",
];

/** The Liquidation guardian's bounds and pacing beyond BORROW_RULES' trigger and target (flows/defi-jobs.md §3). */
export const GUARDIAN = {
  minTrigger: 1.05,
  maxTrigger: 2,
  /** The target sits at least this far above the trigger, so one action doesn't leave it under again. */
  minGap: 0.1,
  maxTarget: 3,
  defaultPerActionUsd: 2,
  defaultBudgetUsd: 10,
  /** An ask waits this long: a falling loan can't wait ten minutes. */
  askTtlS: 300,
  /** A blocked check is written again only after this long, or when health falls this much further. */
  blockedQuietS: 600,
  blockedStepHealth: 0.05,
} as const;

export const AUTONOMY = ["watch", "ask", "auto"] as const;
export type Autonomy = (typeof AUTONOMY)[number];

export const AGENT_RULES = {
  /** "On its own" needs this many decisions on record first (flows/agents.md §3). */
  autoNeedsDecisions: 5,
  /** An ask waits this long for the owner, then edits itself to "Expired · nothing was sent". */
  askTtlS: 600,
  /** Agents per owner per network (`agent-max-count`). */
  maxPerOwner: 5,
  /** The runner wakes each agent this often to see whether anything changed. */
  checkEveryS: 60,
  /** A quiet check (nothing new, nothing moved) is folded on the Decisions tab and not written to Hedera. */
  quietMoveBps: 15,
  /** At most one money decision per series per round. */
  oneCallPerRound: true,
  /** The last N reads and lessons the model sees. */
  memoryShown: { knows: 20, saw: 12, learned: 8 },
  /** Names: 3–24 characters; unique per network. */
  nameMin: 3,
  nameMax: 24,
  bioMax: 160,
  pictureMaxBytes: 5 * 1024 * 1024,
  /** Copied into HCS-1 at this size (PNG/WebP/SVG); the original stays only in the owner's browser. */
  picturePx: 256,
} as const;

/**
 * An agent's own account holds HBAR for fees only (its owner's USDC moves through the owner's allowance to the vault).
 * Sized from measured fees (D32): an `enterFor` ≈ 0.25 HBAR at the relay's gas, a live request ≈ 0.3, each HCS record
 * ≈ 0.0009; a day of 40 decisions and 12 calls ≈ 4 HBAR. Test-account owners' agents are topped up once a day.
 */
export const AGENT_FLOAT = {
  startHbar: 8,
  topUpBelowHbar: 3,
  topUpToHbar: 8,
  /** Below this it can't act: `agent-out-of-hbar`. */
  minToActHbar: 0.6,
} as const;

/**
 * A Liquidation guardian spends only when it rescues: one `repayFor` or `topUpFor` and its two HCS records, 0.35 HBAR
 * measured on testnet (the House Guardian's first repay, 6 Dec: 0.326 for the call at its estimated gas, plus the
 * records). Its watching is reads, which cost nothing, so it starts with enough for five rescues, what its budget
 * allows at the default size per action ($10 at $2).
 */
export const GUARDIAN_FLOAT = {
  startHbar: 2.5,
  topUpBelowHbar: 1.2,
  topUpToHbar: 2.5,
  perRescueHbar: 0.35,
} as const;

/** Test reads one owner may ask for in a day: each is a real model call on live data, with nothing sent. */
export const TEST_READS_PER_DAY = 25;

/** The HBAR float an agent of this kind starts with and is topped up to. */
export function floatOf(kind: string): {
  startHbar: number;
  topUpBelowHbar: number;
  topUpToHbar: number;
  minToActHbar: number;
} {
  if (kind === "liquidation_guardian") return { ...AGENT_FLOAT, ...GUARDIAN_FLOAT };
  if (kind === "treasury") return TREASURY_FLOAT;
  return AGENT_FLOAT;
}

/** The News trader's inputs and their defaults (flows/agents.md §5). */
export const NEWS_TRADER = {
  defaultAssets: ["BTC", "ETH"] as Asset[],
  defaultCadences: ["5m", "15m"] as const,
  /** A move this large since its last decision is a trigger on its own. */
  defaultMoveBps: 30,
  /** Headlines older than this are not news. */
  freshMinutes: 90,
  /** Below this stated chance of being right it holds. */
  minEdge: 0.04,
  /** Asks the model for at most this many headlines a decision. */
  headlinesShown: 8,
} as const;

/**
 * Smart DCA (flows/defi-jobs.md §1): buys HBAR with its owner's USDC once a period on DcaScheduler, sized between the
 * owner's bounds by where HBAR stands against its 7-day average and how volatile it is, or skipped with a reason.
 */
export const SMART_DCA = {
  periods: [
    { id: "hourly", seconds: 3_600 },
    { id: "daily", seconds: 86_400 },
    { id: "weekly", seconds: 604_800 },
  ],
  defaultBaseUsd: 0.5,
  defaultMinMul: 0.5,
  defaultMaxMul: 2,
  /** Size rises this many percent for each 1% HBAR is under its 7-day average (4% under → 1.24×). */
  slope: 6,
  /** Volatility "high" when the last day's hourly moves are this many times the week's; then size × `highVolFactor`. */
  highVolRatio: 1.5,
  highVolFactor: 0.8,
  averageDays: 7,
  /** Below this a buy isn't worth its gas: the rule skips (`dca-under-floor`). */
  defaultFloorUsd: 0.25,
  /** HBAR the owner deposits for the Hedera schedule backstop: about this many runs at today's gas. */
  backstopRuns: 2,
} as const;
export type DcaPeriod = (typeof SMART_DCA.periods)[number]["id"];

/**
 * The Order manager (flows/defi-jobs.md §2): keeps a buy under HBAR's price and/or a sell over it on the order vault,
 * moves an order when the price drifts from it, cancels when told. Every order names its venue.
 */
export const ORDER_MANAGER = {
  defaultSizeUsd: 1,
  defaultBuyBelowBps: 300,
  defaultSellAboveBps: 300,
  /** It moves an order once the price has drifted this far from where the order was set. */
  defaultMoveAfterBps: 200,
  minDistanceBps: 50,
  maxDistanceBps: 2_000,
  /** Orders it keeps open at once. */
  maxOpen: 2,
  /** The keeper checks open orders against the pool this often. */
  keeperEveryS: 20,
  venues: ["order_vault", "saucerswap"] as const,
} as const;
export type OrderVenue = (typeof ORDER_MANAGER.venues)[number];

/** Keyless RSS (research 02 §6); each polled every 60 s, de-duplicated by link. */
export const NEWS_SOURCES = [
  { id: "coindesk", name: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { id: "theblock", name: "The Block", url: "https://www.theblock.co/rss.xml" },
  { id: "cointelegraph", name: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { id: "decrypt", name: "Decrypt", url: "https://decrypt.co/feed" },
  { id: "bitcoinmagazine", name: "Bitcoin Magazine", url: "https://bitcoinmagazine.com/.rss/full/" },
  { id: "defiant", name: "The Defiant", url: "https://thedefiant.io/api/feed" },
] as const;
export type NewsSourceId = (typeof NEWS_SOURCES)[number]["id"];
export const NEWS_POLL_MS = 60_000;

/** Which words tie a headline to an asset. */
export const ASSET_WORDS: Record<Asset, RegExp> = {
  BTC: /\b(bitcoin|btc|satoshi|microstrategy|strategy inc|spot etf)\b/i,
  ETH: /\b(ether|ethereum|eth|vitalik|layer[- ]?2|l2s?)\b/i,
  HBAR: /\b(hedera|hbar|hashgraph)\b/i,
};

/** The three starting styles in the persona step. */
export const PERSONAS = {
  careful: "Careful. Acts only on clear, fresh news that moves the price; holds when headlines disagree.",
  contrarian: "Contrarian. Fades crowded moves when a headline looks priced in; small stakes.",
  momentum: "Momentum. Follows a fresh headline in the direction the price already moves.",
} as const;
export type Persona = keyof typeof PERSONAS;

/**
 * The same three styles in each DeFi job's own terms: a guardian's style is about when and how it rescues, a
 * treasury agent's about how it proposes, not about calling rounds on headlines.
 */
export const JOB_PERSONAS: Partial<Record<AgentKind, Record<Persona, string>>> = {
  smart_dca: {
    careful: "Careful. Keeps each buy near its base size; buys more only on a clear dip with calm news.",
    contrarian: "Contrarian. Buys more into fear and less into euphoria.",
    momentum: "Momentum. Buys more when the trend and the news turn up, less when they turn down.",
  },
  order_manager: {
    careful: "Careful. Moves an order only when the price has clearly left it behind.",
    contrarian: "Contrarian. Sets buys deeper when the news is euphoric and closer when it is fearful.",
    momentum: "Momentum. Follows the price: moves orders after it as the trend runs.",
  },
  liquidation_guardian: {
    careful: "Early. Acts as soon as health is under the trigger and restores the full target in one action.",
    contrarian:
      "Thrifty. Spends the least that restores the target; prefers the source that leaves the owner more.",
    momentum:
      "Trend-aware. Treats a falling HBAR with bad news as urgent and repays rather than adding more HBAR.",
  },
  treasury: {
    careful: "Careful. Proposes small swaps toward the target, only when the drift is clear.",
    contrarian: "Steady. Proposes a swap back to the target whenever the drift passes the trigger.",
    momentum: "News-aware. Proposes sooner, or holds off, when HBAR headlines move the price.",
  },
};

/** The style line the model reads for this kind and persona. */
export function personaLine(kind: string, persona: Persona): string {
  return JOB_PERSONAS[kind as AgentKind]?.[persona] ?? PERSONAS[persona];
}

/** Seasons (S03 decision 5): 7 days from Monday 00:00 UTC; Season 1 started with S03's first deploy. */
export const SEASON = {
  firstStartMs: Date.UTC(2026, 11, 5, 0, 0, 0),
  lengthDays: 7,
  minDecisionsToRank: 5,
} as const;

/** Season n's bounds: the first runs from the opening to the first Monday, then a week each (Monday 00:00 UTC). */
export function seasonBounds(n: number): { n: number; startMs: number; endMs: number } {
  const monday = Date.UTC(2026, 11, 7);
  if (n <= 1) return { n: 1, startMs: SEASON.firstStartMs, endMs: monday };
  const week = 7 * 86_400_000;
  const startMs = monday + (n - 2) * week;
  return { n, startMs, endMs: startMs + week };
}

export function seasonOf(ms: number): { n: number; startMs: number; endMs: number } {
  const monday = Date.UTC(2026, 11, 7);
  if (ms < monday) return { n: 1, startMs: SEASON.firstStartMs, endMs: monday };
  const week = 7 * 86_400_000;
  const n = 2 + Math.floor((ms - monday) / week);
  const startMs = monday + (n - 2) * week;
  return { n, startMs, endMs: startMs + week };
}

/** ERC-8004's canonical IdentityRegistry on Hedera testnet (research 04 §1, `0.0.7919997`); none on mainnet yet. */
export const ERC8004_IDENTITY = {
  testnet: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
  mainnet: null,
} as const;

export const erc8004IdentityAbi = [
  {
    type: "function",
    name: "register",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentURI", type: "string" }],
    outputs: [{ name: "agentId", type: "uint256" }],
  },
  {
    type: "event",
    name: "Registered",
    inputs: [
      { name: "agentId", type: "uint256", indexed: true },
      { name: "agentURI", type: "string", indexed: false },
      { name: "owner", type: "address", indexed: true },
    ],
  },
  {
    type: "event",
    name: "Transfer",
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "tokenId", type: "uint256", indexed: true },
    ],
  },
] as const;

/**
 * What the Create agent stepper makes (flows/agents.md §1), checked the same way by the stepper, the API that saves it
 * and the worker that publishes it. Limits are dollars; the owner signs them on chain at publish (AgentPolicy and the
 * USDC allowance), so these are what is asked for, and the contract is what enforces them.
 */
export const agentDraftSchema = z
  .object({
    kind: z.enum(AGENT_KINDS),
    name: z
      .string()
      .trim()
      .min(AGENT_RULES.nameMin)
      .max(AGENT_RULES.nameMax)
      .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u, "Letters, numbers, spaces and . _ ' - only"),
    bio: z.string().trim().max(AGENT_RULES.bioMax),
    picture: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("face"), roll: z.number().int().min(0).max(10_000) }),
      z.object({
        kind: z.literal("upload"),
        mime: z.enum(["image/png", "image/webp", "image/jpeg"]),
        // 256 px, cut in the browser: far under the 5 MB the owner may choose from.
        base64: z.string().max(400_000),
      }),
    ]),
    persona: z.enum(Object.keys(PERSONAS) as [Persona, ...Persona[]]),
    instructions: z.string().trim().max(600),
    /** A News trader's sources and markets; Smart DCA and the Order manager read HBAR news from these sources too. */
    inputs: z.object({
      assets: z.array(z.enum(ASSETS)).min(1),
      cadences: z.array(z.enum(["5m", "15m"])).min(1),
      sources: z.array(z.enum(NEWS_SOURCES.map((s) => s.id) as [NewsSourceId, ...NewsSourceId[]])).min(1),
      /** RSS or Atom feeds its owner added (public https, checked when added); read beside the built-in sources. */
      feeds: z.array(z.string().url().startsWith("https://").max(300)).max(3).optional(),
      moveBps: z.number().int().min(5).max(500),
    }),
    /** Smart DCA's plan, signed by the owner on DcaScheduler at publish. */
    dca: z
      .object({
        baseUsd: z.number().min(0.1).max(100),
        minMul: z.number().min(0.1).max(1),
        maxMul: z.number().min(1).max(4),
        period: z.enum(SMART_DCA.periods.map((p) => p.id) as [DcaPeriod, ...DcaPeriod[]]),
        /** The first buy's UTC hour for daily and weekly plans. */
        atUtcHour: z.number().int().min(0).max(23),
        floorUsd: z.number().min(0).max(100),
      })
      .nullish(),
    /** The Liquidation guardian's terms, signed by the owner on MorphoGuardian at publish (`guard`). */
    guardian: z
      .object({
        trigger: z.number().min(1.05).max(2),
        target: z.number().min(1.15).max(3),
        source: z.enum(["repay", "collateral", "both"]),
        /** HBAR the owner wraps to WHBAR at publish for top-ups (0 when it only repays). */
        hbarForTopUps: z.number().min(0).max(100_000),
      })
      .nullish(),
    /** The Treasury agent's terms: the treasury it proposes moves for and the mix its owners want. */
    treasury: z
      .object({
        account: z.string().regex(/^0\.0\.\d+$/),
        targetUsdcPct: z.number().int().min(0).max(100),
        driftPct: z.number().int().min(TREASURY_AGENT.minDriftPct).max(TREASURY_AGENT.maxDriftPct),
        maxMoveUsd: z.number().min(TREASURY_AGENT.minMoveUsd).max(TREASURY_AGENT.maxMoveUsd),
      })
      .nullish(),
    /** The Order manager's orders, kept on the order vault under the owner's grant. */
    orders: z
      .object({
        sides: z.array(z.enum(["buy", "sell"])).min(1),
        sizeUsd: z.number().min(0.25).max(100),
        buyBelowBps: z.number().int().min(ORDER_MANAGER.minDistanceBps).max(ORDER_MANAGER.maxDistanceBps),
        sellAboveBps: z.number().int().min(ORDER_MANAGER.minDistanceBps).max(ORDER_MANAGER.maxDistanceBps),
        moveAfterBps: z.number().int().min(50).max(2_000),
        /** HBAR the owner leaves on the vault for sells at publish. */
        hbarForSells: z.number().min(0).max(100_000),
        venue: z.enum(ORDER_MANAGER.venues),
      })
      .nullish(),
    autonomy: z.enum(AUTONOMY),
    limits: z.object({
      perTradeUsd: z.number().positive().max(100),
      perDayUsd: z.number().positive().max(1000),
      budgetUsd: z.number().positive().max(10_000),
      /** The UTC day number (days since 1970) its policy stops; 0 for no end. */
      expiresDay: z.number().int().min(0),
      /** On its own, a call above this stake still asks the owner first (enforced by the agent's gate). */
      askAboveUsd: z.number().positive().max(100).nullish(),
      /** It stops after this many lost calls in a row, until its owner resumes it (enforced by the agent's gate). */
      stopAfterLosses: z.number().int().min(1).max(50).nullish(),
    }),
    copiedFrom: z.string().uuid().nullish(),
  })
  .superRefine((draft, ctx) => {
    if (draft.kind === "smart_dca" && !draft.dca)
      ctx.addIssue({ code: "custom", path: ["dca"], message: "Smart DCA needs its plan" });
    if (draft.kind === "order_manager" && !draft.orders)
      ctx.addIssue({ code: "custom", path: ["orders"], message: "The Order manager needs its orders" });
    if (draft.kind === "treasury" && !draft.treasury)
      ctx.addIssue({ code: "custom", path: ["treasury"], message: "The Treasury agent needs its treasury" });
    if (draft.kind === "treasury" && draft.autonomy !== "ask")
      ctx.addIssue({ code: "custom", path: ["autonomy"], message: "kind-treasury-autonomy" });
    if (draft.kind === "liquidation_guardian" && !draft.guardian)
      ctx.addIssue({ code: "custom", path: ["guardian"], message: "The guardian needs its terms" });
    if (
      draft.kind === "liquidation_guardian" &&
      draft.guardian &&
      draft.guardian.target < draft.guardian.trigger + 0.1
    )
      ctx.addIssue({ code: "custom", path: ["guardian", "target"], message: "guardian-target-low" });
    if (draft.kind === "order_manager" && draft.orders?.venue === "saucerswap")
      ctx.addIssue({ code: "custom", path: ["orders", "venue"], message: "orderbook-testnet" });
  });
export type AgentDraft = z.infer<typeof agentDraftSchema>;
