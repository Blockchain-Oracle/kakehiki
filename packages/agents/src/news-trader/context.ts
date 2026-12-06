import type { Asset, Autonomy, Check, Persona } from "@kakehiki/core";
import type { Headline } from "../news/rss";

/** What a News trader's owner set in the stepper (flows/agents.md §5). */
export interface NewsTraderInputs {
  assets: Asset[];
  cadences: ("5m" | "15m")[];
  sources: string[];
  /** Feeds its owner added; their headlines arrive as source `feed:<url>`. */
  feeds?: string[];
  /** A move this large (basis points) since its last decision is a trigger on its own. */
  moveBps: number;
  persona: Persona;
  /** The owner's own words to the agent, if any. */
  instructions: string;
}

/** The limits its owner signed on chain (AgentPolicy) and what is left of today. */
export interface LimitsView {
  perTradeUsd: number;
  perDayUsd: number;
  spentTodayUsd: number;
  /** The vault's minimum stake and its per-trade cap for everyone. */
  minStakeUsd: number;
  houseTradeCapUsd: number;
  /** The owner's USDC and their allowance to the vault, as the mirror shows them. */
  ownerUsdc: number;
  ownerAllowance: number;
  /** On its own, a call above this stake still asks first; null when not set. */
  askAboveUsd: number | null;
  /** Lost calls in a row that stop it; null when not set. */
  stopAfterLosses: number | null;
  /** Its lost calls in a row since its owner last resumed it (voided rounds don't count either way). */
  lossStreak: number;
}

/** An asset as the oracle shows it now, with its recent moves. */
export interface AssetView {
  asset: Asset;
  price: number;
  /** The oracle's own second for that price. */
  ms: number;
  move5mBps: number;
  move15mBps: number;
  move60mBps: number;
}

/** A series' next round, priced by the book now. */
export interface SeriesView {
  asset: Asset;
  cadence: "5m" | "15m";
  /** The next round's start (seconds); calls close 10 s before it. */
  startS: number;
  closesS: number;
  /** What a share costs on each side now (0–1), from `RoundBook.quoteNext`. */
  up: number;
  down: number;
  /** Already called this round by this agent. */
  calledAlready: boolean;
}

export interface MemoryView {
  knows: string[];
  saw: string[];
  learned: string[];
}

/** Everything one decision is made on; its canonical JSON's hash is the record's `inputs`. */
export interface DecisionContext {
  nowMs: number;
  agent: { name: string; persona: Persona; instructions: string; autonomy: Autonomy };
  assets: AssetView[];
  series: SeriesView[];
  headlines: Headline[];
  limits: LimitsView;
  memory: MemoryView;
  /** Why it is deciding now. */
  triggers: Trigger[];
}

export type Trigger =
  | { kind: "headline"; asset: Asset; headlineId: string }
  | { kind: "move"; asset: Asset; bps: number }
  | { kind: "owner" }
  | { kind: "schedule" };

/** The model's structured verdict, validated by schema before the gate sees it. */
export interface Verdict {
  action: "call" | "hold";
  asset: Asset | null;
  cadence: "5m" | "15m" | null;
  side: "up" | "down" | null;
  stakeUsd: number | null;
  /** Its chance the chosen side wins (0–1); for a hold, its best guess for the best option it saw. */
  chance: number;
  why: string;
  /** Headline ids it relied on. */
  headlines: string[];
  /** Options it weighed and turned down, each in a few words. */
  rejected: string[];
}

export interface Usage {
  model: string;
  effort: string;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  costUsd: number;
  ms: number;
}

/** The gate's ruling after the model: what it may do, and every check with who enforces it. */
export interface Ruling {
  outcome: "act" | "hold" | "blocked" | "asked";
  /** The condition id when blocked (capability-graph.yaml), e.g. `agent-limit-day`. */
  condition: string | null;
  checks: (Check & { enforcer: "hedera" | "contract" | "gate" | "house" })[];
  /** The call it makes (or would make), when the verdict is a call. */
  call: {
    asset: Asset;
    cadence: "5m" | "15m";
    side: "up" | "down";
    stakeUsd: number;
    price: number;
    startS: number;
  } | null;
  why: string;
}
