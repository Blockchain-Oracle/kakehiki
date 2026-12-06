/// <reference path="./web-globals.d.ts" />
import type { EntityId } from "./ids";

/**
 * The records every agent writes to its own HCS topic (PLAN F14, `flows/agents.md` §2): a decision record before it
 * acts (also when it holds or is blocked), and an execution record after. Keys are always in the order written
 * here, so the same record gives the same bytes in the worker and in a browser re-checking the chain; `prev` is the
 * SHA-256 of the previous record's bytes on the same topic, so a gap or an edit breaks the chain (A4).
 */
export const RECORD_VERSION = 1;

/** HCS accepts 1,024 bytes per chunk; a record is one chunk, so it keeps one transaction id across retries. */
export const MAX_RECORD_BYTES = 1024;

/** The rationale's length on the topic; the full reasoning, when longer, lives in the agent's memory. */
export const MAX_WHY_CHARS = 200;
/** However many checks a record carries, its rationale keeps at least this much on the topic. */
export const MIN_WHY_CHARS = 60;

export type Sha256 = `0x${string}`;

export type DecisionOutcome = "act" | "hold" | "blocked" | "asked";

/** One guardrail as the agent weighed it: its limit, the value it saw, and whether it passed. */
export interface Check {
  name: string;
  limit: string;
  value: string;
  pass: boolean;
}

/** One price the decision read, with the oracle's own second. */
export interface Feed {
  /** Supra pair id, or the pool's id for a pool price. */
  src: string;
  price: string;
  ms: number;
}

export interface DecisionFields {
  /** The agent's Hedera account. */
  agent: EntityId;
  /** The agent's own decision counter, from 1. */
  n: number;
  ts: number;
  outcome: DecisionOutcome;
  /** What it does (or would have done): `set_sigma`, `set_spread`, `hold_new_risk`, `swap`, `call_up`… */
  action: string;
  /** Where: an asset, a series, a pool. */
  market: string | null;
  /** The new value or the amount, as text so nothing rounds. */
  size: string | null;
  /** The value it replaces, or the price it acts at. */
  px: string | null;
  why: string;
  checks: Check[];
  feeds: Feed[];
  /** SHA-256 of the exact inputs it decided on (kept in the database, shown on the decision page). */
  inputs: Sha256;
  /** The model and version, or null when a rule decided without one. */
  model: string | null;
  /** A trading agent's stated chance of being right, 0–1 (scored by Brier once the round resolves, A7). */
  chance?: number | null;
  /** SHA-256 of the headlines it read (source, title, link, time), kept whole in the database. */
  news?: Sha256 | null;
  /** SHA-256 of its memory as the model saw it (what it knows, saw and learned). */
  mem?: Sha256 | null;
  /** The model's reasoning effort, when a model decided. */
  effort?: string | null;
}

export type ExecutionStatus = "done" | "failed" | "refused" | "skipped";

export interface ExecutionFields {
  agent: EntityId;
  /** The decision's `n`. */
  ref: number;
  ts: number;
  status: ExecutionStatus;
  /** The transaction's hash or Hedera id, or null when nothing was sent. */
  tx: string | null;
  /** What the network charged, in HBAR, as text. */
  fee: string | null;
  /** What it got: the amount out, the value now on chain, or the contract's refusal. */
  fill: string | null;
}

const clip = (text: string, chars: number) => (text.length > chars ? `${text.slice(0, chars - 1)}…` : text);

/**
 * How a record carries its checks, fullest first: each with its limit and value; each by name with whether it
 * passed; or how many there were and the names of any that failed. The decision page and the API keep every check
 * whole whichever form the record used.
 */
const CHECK_FORMS = ["full", "named", "count"] as const;
type CheckForm = (typeof CHECK_FORMS)[number];

function checksField(checks: Check[], form: CheckForm): object {
  if (form === "full")
    return checks.map((c) => ({ name: c.name, limit: c.limit, value: c.value, pass: c.pass }));
  if (form === "named") return checks.map((c) => ({ name: c.name, pass: c.pass }));
  return { n: checks.length, failed: checks.filter((c) => !c.pass).map((c) => c.name) };
}

const byteLength = (text: string) => new TextEncoder().encode(text).length;

/**
 * The decision record's bytes, keys in their fixed order. A record over one HCS chunk first gives its rationale up,
 * never under `MIN_WHY_CHARS`; if that is not enough it carries its checks in a shorter form (`CHECK_FORMS`) and
 * starts the rationale again from `MAX_WHY_CHARS`. The same fields always give the same bytes, so its hash checks
 * out. It throws only when even the shortest form would not fit.
 */
export function decisionRecord(f: DecisionFields, prev: Sha256 | null): string {
  let body = "";
  for (const form of CHECK_FORMS) {
    const checks = checksField(f.checks, form);
    let chars = MAX_WHY_CHARS;
    for (;;) {
      body = JSON.stringify(decisionBody(f, clip(f.why, chars), checks, prev));
      const over = byteLength(body) - MAX_RECORD_BYTES;
      if (over <= 0) return body;
      if (chars <= MIN_WHY_CHARS) break;
      chars = Math.max(MIN_WHY_CHARS, Math.min(chars, f.why.length) - over);
    }
  }
  return checked(body);
}

function decisionBody(f: DecisionFields, why: string, checks: object, prev: Sha256 | null): object {
  return {
    v: RECORD_VERSION,
    t: "decision",
    agent: f.agent,
    n: f.n,
    ts: f.ts,
    outcome: f.outcome,
    action: f.action,
    market: f.market,
    size: f.size,
    px: f.px,
    why,
    checks,
    feeds: f.feeds.map((x) => ({ src: x.src, price: x.price, ms: x.ms })),
    inputs: f.inputs,
    model: f.model,
    // An agent's extra fields, only when present: the House's records keep their bytes.
    ...(f.effort !== undefined ? { effort: f.effort } : {}),
    ...(f.chance !== undefined ? { chance: f.chance } : {}),
    ...(f.news !== undefined ? { news: f.news } : {}),
    ...(f.mem !== undefined ? { mem: f.mem } : {}),
    prev,
  };
}

/** The execution record's bytes; a `fill` too long for one chunk (a contract's whole refusal) is clipped to fit. */
export function executionRecord(f: ExecutionFields, prev: Sha256 | null): string {
  const body = (fill: string | null) =>
    JSON.stringify({
      v: RECORD_VERSION,
      t: "execution",
      agent: f.agent,
      ref: f.ref,
      ts: f.ts,
      status: f.status,
      tx: f.tx,
      fee: f.fee,
      fill,
      prev,
    });
  let fill = f.fill;
  let text = body(fill);
  for (let over = byteLength(text) - MAX_RECORD_BYTES; over > 0 && fill && fill.length > 1; ) {
    fill = clip(fill, Math.max(1, fill.length - over - 1));
    text = body(fill);
    over = byteLength(text) - MAX_RECORD_BYTES;
  }
  return checked(text);
}

/**
 * A finished day of the House's books (R58), on the House agent's own topic in the same chain as its decisions: the
 * calls' results split by who funded the caller, the fees it earned, what it spent by kind, the top-ups it received
 * and its thinking. `rows` is the SHA-256 of the day's call rows (`ledgerRows`), so the page's table can be checked.
 */
export interface LedgerFields {
  agent: EntityId;
  day: string;
  ts: number;
  calls: number;
  /** The vault's result from callers we fund and from outside, USDC base units, signed. */
  ours: string;
  outside: string;
  /** Settlement fees the vault paid the agent, USDC base units, and how many. */
  fees: string;
  feeCount: number;
  /** What the agent spent, tinybars, in all and by kind; and in dollars at each hour's network rate. */
  spent: string;
  spentUsd: string;
  kinds: Record<string, string>;
  /** HBAR it bought with its own USDC, and HBAR it sent out (into the pool), tinybars. */
  bought: string;
  sent: string;
  /** HBAR it received, tinybars: in all, and the part from accounts we fund. */
  toppedUp: string;
  toppedUpOurs: string;
  thinking: { decisions: number; model: number; usd: string; tx: string | null };
  rows: Sha256;
}

export function ledgerRecord(f: LedgerFields, prev: Sha256 | null): string {
  return fit({
    v: RECORD_VERSION,
    t: "ledger",
    agent: f.agent,
    day: f.day,
    ts: f.ts,
    calls: f.calls,
    ours: f.ours,
    outside: f.outside,
    fees: f.fees,
    feeCount: f.feeCount,
    spent: f.spent,
    spentUsd: f.spentUsd,
    kinds: f.kinds,
    bought: f.bought,
    sent: f.sent,
    toppedUp: f.toppedUp,
    toppedUpOurs: f.toppedUpOurs,
    thinking: {
      decisions: f.thinking.decisions,
      model: f.thinking.model,
      usd: f.thinking.usd,
      tx: f.thinking.tx,
    },
    rows: f.rows,
    prev,
  });
}

function fit(record: object): string {
  return checked(JSON.stringify(record));
}

function checked(body: string): string {
  const bytes = byteLength(body);
  if (bytes > MAX_RECORD_BYTES)
    throw new Error(`A record is ${bytes} bytes; one HCS chunk holds ${MAX_RECORD_BYTES}`);
  return body;
}

/** SHA-256 of a record's bytes (or of any text, such as a decision's inputs): what the next record's `prev` holds. */
export async function sha256(text: string): Promise<Sha256> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return `0x${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** JSON with object keys sorted at every depth and bigints as text: the bytes a decision's `inputs` hash is over. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    if (typeof v === "bigint") return v.toString();
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)),
      );
    }
    return v;
  });
}

/**
 * Checks a topic's records in sequence order: each `prev` is the hash of the record before it, and the first has
 * none. Returns the index of the first record that breaks the chain, or null when it is whole.
 */
export async function brokenAt(records: readonly string[]): Promise<number | null> {
  let prev: Sha256 | null = null;
  for (const [i, body] of records.entries()) {
    const parsed = JSON.parse(body) as { prev?: unknown };
    if (parsed.prev !== prev) return i;
    prev = await sha256(body);
  }
  return null;
}
