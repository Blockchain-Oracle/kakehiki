import type { Autonomy } from "./agents";
import type { Asset } from "./assets";
import type { Cadence } from "./market";

/*
 * Voice (flows/voice.md, acceptance/S07.md): GPT-Live talks, our server answers its delegations. What someone said is
 * read here into a fact to look up (answered from server state with no model call, D29), a write that becomes a card
 * on screen (never run from speech, D10), an action that moves no money (run at once), or a question for an agent's
 * own brain. A spoken number that differs from the facts sent is caught by `readbackMismatch`.
 */

export const VOICE = {
  model: "gpt-live-1.1",
  /** The built-in voices offered in Settings → Voice; the first is the default. */
  voices: ["marin", "cedar", "coral", "sage", "verse", "ash"] as const,
  /** GPT-Live says "let me check" if our answer takes longer than this; a fact answer usually beats it. */
  ackDelayMs: 700,
  /** Minutes of talking a day ($0.05 a minute, research/05 §1.1): a visitor, a test account, a connected wallet. */
  minutesPerDay: { visitor: 3, test: 5, wallet: 20 },
  /** One call ends after this long whatever happens. */
  maxCallS: 600,
  /** "Still there?" after this much silence, and the call ends this much later. */
  silenceAskS: 20,
  silenceEndS: 30,
} as const;
export type VoiceName = (typeof VOICE.voices)[number];

export type VoiceFact =
  | { kind: "price"; asset: Asset }
  | { kind: "balance" }
  | { kind: "positions" }
  | { kind: "guardian" }
  | { kind: "agent-status"; agent: string | null }
  | { kind: "agent-last"; agent: string | null }
  /** "What is a 15-minute round?": how the product works, said in the screens' own words. */
  | { kind: "explain"; topic: ExplainTopic; cadence: Cadence | null };

/** What "how does it work" questions can be about, checked in this order (the most specific word wins). */
export const EXPLAIN_TOPICS = [
  "guardian",
  "treasury",
  "records",
  "network",
  "house",
  "agents",
  "round",
] as const;
export type ExplainTopic = (typeof EXPLAIN_TOPICS)[number];
const EXPLAIN_WORDS: Record<ExplainTopic, RegExp> = {
  guardian: /\b(guardian|guardians|liquidat\w*|health factor|borrow\w*|loan|loans|collateral)\b/,
  treasury: /\b(treasury|treasuries|multisig|multi-sig|threshold|shared money)\b/,
  records: /\b(record|records|recorded|log|logged|logs|topic|hcs|consensus|proof|proofs|verify)\b/,
  network: /\b(test ?net|main ?net|test money|test hbar|faucet)\b/,
  house: /\b(house|counterparty|vault)\b/,
  agents: /\b(agent|agents|bot|bots|autonomy|news trader|smart dca|dca|order manager)\b/,
  round:
    /\b(round|rounds|market|markets|series|(5|five|15|fifteen)[ -]?min\w*|up or down|payout|payouts|settle\w*|tie|shares?|oracle|supra)\b/,
};

/** Writes: each becomes a card with Confirm and Change; nothing runs from speech. */
export type VoiceWrite =
  | {
      kind: "call";
      asset: Asset | null;
      side: "up" | "down" | null;
      usd: number | null;
      cadence: Cadence | null;
    }
  | { kind: "repay"; usd: number | null; all: boolean }
  | { kind: "top-up"; hbar: number | null }
  | { kind: "budget"; agent: string | null; usd: number | null }
  | { kind: "autonomy"; agent: string | null; autonomy: Autonomy | null }
  | { kind: "delete"; agent: string | null }
  | { kind: "mainnet" }
  | { kind: "treasury-sign" }
  /** An "Ask me first" agent's waiting ask: approving sends it with the agent's own key. */
  | { kind: "approve-ask"; agent: string | null }
  /** Resuming restarts an agent that may trade on its own, so it's confirmed on screen too. */
  | { kind: "resume"; agent: string | null };

/** Actions that move no money: run at once, said back. */
export type VoiceAct =
  | { kind: "pause"; agent: string | null }
  | { kind: "check"; agent: string | null }
  | { kind: "testnet" }
  | { kind: "teach"; agent: string | null; text: string }
  | { kind: "decline-ask"; agent: string | null };

export type VoiceIntent =
  | { type: "fact"; fact: VoiceFact }
  | { type: "write"; write: VoiceWrite }
  | { type: "act"; act: VoiceAct }
  | { type: "ask"; agent: string | null };

const UNITS: Record<string, number> = {
  zero: 0,
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

/**
 * Spelled-out numbers to digits, in place: "three dollars" → "3 dollars", "twenty five" → "25", "a hundred" → "100",
 * "half a dollar" → "0.5 dollar", "fifty cents" → "0.5 dollars". "a"/"an" count only before a unit word.
 */
export function digitsFor(text: string): string {
  let s = ` ${text.toLowerCase().replace(/[‐-―]/g, "-")} `;
  s = s.replace(/\bhalf an? (dollar|buck|hbar)\b/g, "0.5 $1");
  s = s.replace(/\b(a|one) (dollar|buck)s? and (a )?half\b/g, "1.5 dollars");
  const word = Object.keys(UNITS).join("|");
  const tens = Object.keys(TENS).join("|");
  // "twenty-five", "twenty five", "a hundred and five", "three hundred"
  const pattern = new RegExp(
    `\\b(?:(${word}) hundred(?: and)?(?: (${tens})(?:[- ](${word}))?| (${word}))?|(${tens})(?:[- ](${word}))?|(${word}))\\b(?= ?(\\w+)?)`,
    "g",
  );
  s = s.replace(
    pattern,
    (match, h, ht, hu, hx, t, tu, u, next: string | undefined, offset: number, whole: string) => {
      if (h !== undefined) {
        const hundreds = UNITS[h] ?? 0;
        return String(hundreds * 100 + (TENS[ht] ?? 0) + (UNITS[hu] ?? 0) + (UNITS[hx] ?? 0));
      }
      if (t !== undefined) return String((TENS[t] ?? 0) + (UNITS[tu] ?? 0));
      if (u === "a" || u === "an") {
        // "a dollar", "an hbar", "a hundred" (handled above): otherwise the article stays an article.
        const after = whole.slice(offset + match.length).trimStart();
        return /^(dollar|buck|hbar|usd)/.test(after) ? "1" : match;
      }
      void next;
      return String(UNITS[u] ?? match);
    },
  );
  s = s.replace(/\b(\d+) cents?\b/g, (_m, c: string) => `${Number(c) / 100} dollars`);
  return s.trim();
}

/** The first amount in dollars ("$3", "3 dollars", "3.50 usd", "three bucks"), or null. */
export function dollarsIn(text: string): number | null {
  const s = digitsFor(text).replace(/,(?=\d{3})/g, "");
  const m = s.match(/\$\s?(\d+(?:\.\d+)?)/) ?? s.match(/(\d+(?:\.\d+)?)\s?(?:dollars?|bucks?|usd|usdc)\b/);
  return m?.[1] ? Number(m[1]) : null;
}

/** The first amount in HBAR ("10 hbar", "ten hbars"), or null. */
export function hbarIn(text: string): number | null {
  const s = digitsFor(text).replace(/,(?=\d{3})/g, "");
  const m = s.match(/(\d+(?:\.\d+)?)\s?(?:hbars?|h-bars?|h bars?)\b/);
  return m?.[1] ? Number(m[1]) : null;
}

const ASSET_WORDS: [RegExp, Asset][] = [
  [/\b(btc|bitcoin)\b/, "BTC"],
  [/\b(eth|ether|ethereum)\b/, "ETH"],
  [/\b(hbar|h-bar|h bar|hedera)\b/, "HBAR"],
];

export function assetIn(text: string): Asset | null {
  const s = text.toLowerCase();
  for (const [re, asset] of ASSET_WORDS) if (re.test(s)) return asset;
  return null;
}

/** The agent named in what was said, from the names this person can talk about; longest name first. */
export function agentIn(text: string, names: readonly string[]): string | null {
  const s = ` ${text.toLowerCase().replace(/[^a-z0-9 ]/g, " ")} `;
  const sorted = [...names].sort((a, b) => b.length - a.length);
  for (const name of sorted) {
    const n = name.toLowerCase().replace(/[^a-z0-9 ]/g, " ");
    if (n.trim() && s.includes(` ${n} `)) return name;
    // "Kumo's" reads as "kumo s" after punctuation is dropped.
    if (n.trim() && s.includes(` ${n} s `)) return name;
  }
  return null;
}

const has = (s: string, re: RegExp) => re.test(s);

function explainIn(s: string, agent: string | null): Extract<VoiceFact, { kind: "explain" }> | null {
  // "What is the House?" names the House's own agent, but asks what the House is: the explainer answers it.
  const houseNamed = agent !== null && /^(the )?house$/i.test(agent.trim());
  if (agent && !houseNamed) return null;
  if (
    !has(
      s,
      /\b(what is|what's|whats|what are|what does|what do \w+ (do|mean)|how does|how do (the )?\w+ work|how \w+ works?|tell me about|explain)\b/,
    )
  )
    return null;
  if (has(s, /\b(my|mine|i|i'm|me|why|did|last|latest|doing|today|now|left|should|would)\b/)) return null;
  const topic = EXPLAIN_TOPICS.find((t) => has(s, EXPLAIN_WORDS[t]));
  if (!topic || (houseNamed && topic !== "house")) return null;
  const cadence: Cadence | null = has(s, /\b(15|fifteen)[ -]?min/)
    ? "15m"
    : has(s, /\b(5|five)[ -]?min/)
      ? "5m"
      : null;
  return { kind: "explain", topic, cadence };
}

/**
 * What someone said, read into an intent. `names` are the agents they may talk about (theirs and the House). Order
 * matters: writes and actions are checked before facts, so "repay three dollars" is never answered as a balance.
 */
export function parseUtterance(said: string, names: readonly string[]): VoiceIntent {
  const s = ` ${said
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[?!.,]/g, " ")} `.replace(/\s+/g, " ");
  const agent = agentIn(said, names);

  // Teaching memory (before the "don't" check: what is taught often says "never"): "remember that …", "teach Kumo that …".
  const teach = said.match(/\b(?:remember|note|teach \w+|tell \w+ to remember)(?: that)?[,:]?\s+(.{3,})$/i);
  if (teach?.[1] && has(s, /\b(remember|teach|note that)\b/))
    return { type: "act", act: { kind: "teach", agent, text: teach[1].trim() } };

  // How the product works ("what is a fifteen minute round?", "how does the guardian work?"): never about the
  // person's own things ("my guardian"), a named agent, or what something did.
  const explain = explainIn(s, agent);
  if (explain) return { type: "fact", fact: explain };

  // A question about doing something, or a "don't", is never the thing itself: "how do I pause Kumo?", "do not
  // repay", "what happens if I switch to mainnet?" go to the brain as questions.
  if (
    has(s, /\b(don't|do not|dont|never|stop me|no need to)\b/) ||
    has(
      s,
      /\b(how (do|can|would|should) i|how to|can i|could i|should i|what happens if|what if|is it safe to|why would)\b/,
    )
  )
    return { type: "ask", agent };

  // Network: switching to Testnet moves no money; switching to Mainnet is a card.
  if (has(s, /\b(switch|go|change|move)\b.*\bmain ?net\b/))
    return { type: "write", write: { kind: "mainnet" } };
  if (has(s, /\b(switch|go|change|move|back)\b.*\btest ?net\b/))
    return { type: "act", act: { kind: "testnet" } };

  if (has(s, /\b(repay|pay back|pay off|pay down)\b/))
    return {
      type: "write",
      write: {
        kind: "repay",
        usd: dollarsIn(said),
        all: has(s, /\b(all|everything|in full|whole|entire)\b/),
      },
    };
  if (has(s, /\b(top up|top-up|topup|add collateral|add (\w+ )?hbar|put (in )?more hbar|more collateral)\b/))
    return { type: "write", write: { kind: "top-up", hbar: hbarIn(said) } };
  if (has(s, /\bbudget\b/) && has(s, /\b(set|change|raise|lower|make|increase|decrease|to)\b/))
    return { type: "write", write: { kind: "budget", agent, usd: dollarsIn(said) } };
  if (has(s, /\b(delete|remove|get rid of)\b/) && (agent || has(s, /\bagent\b/)))
    return { type: "write", write: { kind: "delete", agent } };
  if (
    has(s, /\b(sign|approve)\b.*\b(proposal|treasury|schedule)\b|\b(proposal|treasury)\b.*\b(sign|approve)\b/)
  )
    return { type: "write", write: { kind: "treasury-sign" } };
  if (has(s, /\b(approve|accept|go ahead|send it|yes do it)\b/))
    return { type: "write", write: { kind: "approve-ask", agent } };
  if (has(s, /\b(decline|reject|don't do it|do not do it)\b/))
    return { type: "act", act: { kind: "decline-ask", agent } };
  if (
    has(
      s,
      /\bautonomy\b|\b(act on its own|on its own|ask me first|just watch|watch only|let \w+ (trade|act))\b/,
    )
  ) {
    const autonomy: Autonomy | null = has(s, /\b(on its own|auto|automatic|let \w+ (trade|act))\b/)
      ? "auto"
      : has(s, /\b(ask( me)?( first)?)\b/)
        ? "ask"
        : has(s, /\b(watch|watch only|just watch)\b/)
          ? "watch"
          : null;
    return { type: "write", write: { kind: "autonomy", agent, autonomy } };
  }
  // A call on a round: "call BTC up for a dollar", "bet ETH goes down two dollars", "put $1 on HBAR up".
  const side = has(s, /\b(up|higher|rise|rises|above|pump|long)\b/)
    ? "up"
    : has(s, /\b(down|lower|fall|falls|drop|drops|below|dump|short)\b/)
      ? "down"
      : null;
  if (
    has(s, /\b(call|bet|buy|put|back|stake|wager)\b/) &&
    (side !== null || assetIn(said) !== null) &&
    (dollarsIn(said) !== null || side !== null) &&
    !has(s, /\bwhy\b/)
  ) {
    const cadence: Cadence | null = has(s, /\b(15|fifteen)[ -]?min/)
      ? "15m"
      : has(s, /\b(5|five)[ -]?min/)
        ? "5m"
        : null;
    return {
      type: "write",
      write: { kind: "call", asset: assetIn(said), side, usd: dollarsIn(said), cadence },
    };
  }

  if (has(s, /\b(pause|stop|halt|hold off)\b/) && !has(s, /\bwhy\b/))
    return { type: "act", act: { kind: "pause", agent } };
  if (has(s, /\b(resume|unpause|start again|turn \w+ back on|restart)\b/))
    return { type: "write", write: { kind: "resume", agent } };
  if (has(s, /\b(run a check|check now|run now|check the treasury now|look now)\b/))
    return { type: "act", act: { kind: "check", agent } };

  // Facts.
  if (has(s, /\b(guardian|loan|borrow|debt|health|liquidat\w*|collateral)\b/) && !has(s, /\bwhy\b/))
    return { type: "fact", fact: { kind: "guardian" } };
  if (has(s, /\b(balance|how much (money )?do i have|my (money|wallet|funds|usdc|hbar))\b/))
    return { type: "fact", fact: { kind: "balance" } };
  if (has(s, /\b(my (calls|positions|bets|open calls|rounds)|what am i in|what did i call|am i winning)\b/))
    return { type: "fact", fact: { kind: "positions" } };
  const asset = assetIn(said);
  if (
    asset &&
    has(s, /\b(price|doing|at|trading|worth|cost|how much|where|what's|whats|what is|moving|up|down)\b/) &&
    !agent
  )
    return { type: "fact", fact: { kind: "price", asset } };
  if (has(s, /\bwhy\b|\bexplain\b|\breason\b|\bthink\b|\bshould\b/)) return { type: "ask", agent };
  if (has(s, /\b(last|latest|recent)\b.*\b(decision|move|trade|call|action)\b|\bwhat did \w+ (do|decide)\b/))
    return { type: "fact", fact: { kind: "agent-last", agent } };
  if (agent && has(s, /\b(how('s| is| are)|doing|status|running|state|performing|up to)\b/))
    return { type: "fact", fact: { kind: "agent-status", agent } };
  return { type: "ask", agent };
}

export type NumberUnit = "usd" | "hbar" | "pct" | "count" | "plain";

/**
 * Numbers in spoken text with what they measure: "$97,234.56" and "3 dollars" are dollars, "12 HBAR" HBAR, "3.2%" a
 * percent, "5 minutes" or "12 decisions" a count (never a readback), anything else plain ("health 1.60").
 */
export function numbersIn(text: string): { value: number; unit: NumberUnit }[] {
  const s = digitsFor(text).replace(/(\d),(?=\d{3}\b)/g, "$1");
  const out: { value: number; unit: NumberUnit }[] = [];
  const re =
    /(\$\s?)?(\d+(?:\.\d+)?)(\s?(?:k\b|thousand|million))?(\s?(?:dollars?|bucks?|usd|usdc|cents?|hbars?|h-bars?|%|percent|points?|seconds?|minutes?|hours?|days?|weeks?|decisions?|calls?|rounds?|times|of\b|to\b|out of))?/g;
  for (const m of s.matchAll(re)) {
    let value = Number(m[2]);
    const scale = m[3]?.trim();
    if (scale === "k" || scale === "thousand") value *= 1_000;
    else if (scale === "million") value *= 1_000_000;
    const word = m[4]?.trim() ?? "";
    let unit: NumberUnit = "plain";
    if (m[1] || /^(dollars?|bucks?|usd|usdc)$/.test(word)) unit = "usd";
    else if (/^cents?$/.test(word)) {
      unit = "usd";
      value /= 100;
    } else if (/^h-?bars?$/.test(word)) unit = "hbar";
    else if (word === "%" || /^(percent|points?)$/.test(word)) unit = "pct";
    else if (word) unit = "count";
    if (Number.isFinite(value)) out.push({ value, unit });
  }
  return out;
}

/**
 * The readback guard: compares the numbers the voice said with the numbers in the facts we sent, unit by unit. A
 * dollar, HBAR or percent figure with no fact of its kind within rounding (1%, or a cent under a dollar) is a slip;
 * a plain figure is compared only with plain facts, or with dollar facts of its size when it's 100 or more (a price
 * said without "dollars"); counts ("5 minutes") are never compared. Returns the first slip and the fact it should
 * have been, or null.
 */
export function readbackMismatch(spoken: string, factText: string): { said: number; fact: number } | null {
  const facts = numbersIn(factText).filter((f) => f.value !== 0 && f.unit !== "count");
  if (facts.length === 0) return null;
  const close = (a: number, b: number) =>
    Math.abs(a - b) <= Math.max(Math.abs(b) * 0.01, Math.abs(b) < 1 ? 0.01 : 0.005);
  const nearest = (value: number, pool: { value: number }[]) =>
    pool.reduce<number | null>(
      (best, f) => (best === null || Math.abs(f.value - value) < Math.abs(best - value) ? f.value : best),
      null,
    );
  for (const said of numbersIn(spoken)) {
    if (said.value === 0 || said.unit === "count") continue;
    let pool: { value: number }[];
    if (said.unit === "plain") {
      pool = facts.filter(
        (f) =>
          f.unit === "plain" ||
          (f.unit === "usd" && said.value >= 100 && said.value / f.value >= 0.5 && said.value / f.value <= 2),
      );
      // A plain number far from every plain fact is something else ("round 3"); only a near miss is a slip.
      pool = pool.filter((f) => said.value / f.value >= 0.5 && said.value / f.value <= 2);
    } else pool = facts.filter((f) => f.unit === said.unit);
    if (pool.length === 0) continue;
    if (pool.some((f) => close(said.value, f.value))) continue;
    const fact = nearest(said.value, pool);
    if (fact !== null) return { said: said.value, fact };
  }
  return null;
}
