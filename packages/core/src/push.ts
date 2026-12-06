import type { Network } from "./networks";

/**
 * Web push (A1, surfaces/away-api-and-record.md): the kinds a person can switch on and off, and every message's words.
 * One file for the worker that sends them and the web app's Settings that lists them. Titles start "Testnet ·" on
 * Testnet; amounts follow the device's Hide amounts; times are the device's own.
 */
export const PUSH_KINDS = [
  "asks",
  "guardian",
  "treasury",
  "blocked",
  "results",
  "winnings",
  "weekly",
] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

/** On for a new device: every kind but round results (off by default, the spec's table). */
export const PUSH_DEFAULT_KINDS: readonly PushKind[] = PUSH_KINDS.filter((k) => k !== "results");

/** Settings → Notifications, one row per kind. */
export const PUSH_KIND_COPY: Record<PushKind, { label: string; hint: string }> = {
  asks: { label: "Agent asks", hint: "An agent wants your yes before it acts" },
  guardian: { label: "Guardian risk", hint: "A loan near its limit · rings in quiet hours too" },
  treasury: { label: "Treasury signatures", hint: "A proposal needs your signature, or it ran" },
  blocked: { label: "Agent stopped", hint: "An agent can't act, and why · once a day per cause" },
  results: { label: "Round results", hint: "Your call's result when you're not on the site" },
  winnings: { label: "Winnings to collect", hint: "Once per round" },
  weekly: { label: "Weekly summary", hint: "Your agents' week, Mondays" },
};

/** The device a message is written for: its network tag, its Hide amounts, its clock. */
export interface PushDevice {
  net: Network;
  hideAmounts: boolean;
  tz: string;
}

export interface PushMessage {
  title: string;
  body: string;
  /** The exact thing it opens, a path on the app. */
  url: string;
  /** Replaces an earlier notification with the same tag on the device. */
  tag: string;
  /** An agent's ask: the notification offers Approve and Decline. */
  ask?: { agentId: string; askId: string };
  /** Guardian risk: stays until touched and rings in quiet hours. */
  critical?: boolean;
  /** Quiet hours: shown without sound or vibration. */
  silent?: boolean;
}

const HIDDEN = "amount hidden";

const tagged = (d: PushDevice, title: string) => (d.net === "testnet" ? `Testnet · ${title}` : title);
const usd = (d: PushDevice, dollars: number) => (d.hideAmounts ? HIDDEN : `$${dollars.toFixed(2)}`);

/** "12:10" on the device's clock. */
export function pushClock(d: PushDevice, ms: number): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: d.tz }).format(
      ms,
    );
  } catch {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(
      ms,
    );
  }
}

/** "Sat 12:00" on the device's clock. */
function pushDay(d: PushDevice, ms: number): string {
  const day = (tz: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: tz }).format(ms);
  try {
    return `${day(d.tz)} ${pushClock(d, ms)}`;
  } catch {
    return `${day("UTC")} ${pushClock(d, ms)}`;
  }
}

/** Quiet hours, 22:00–07:00 on the device's clock. */
export function inQuietHours(d: PushDevice, ms: number): boolean {
  const hour = Number(pushClock(d, ms).slice(0, 2));
  return hour >= 22 || hour < 7;
}

export const PUSH = {
  /** "{agent} wants to call Up" · "$1.00 · BTC 12:10 · answer by 12:09"; another kind of ask says what it would do. */
  ask(
    d: PushDevice,
    a: {
      agentId: string;
      askId: string;
      name: string;
      call: { asset: string; side: "up" | "down"; stakeUsd: number; startMs: number } | null;
      summary: string;
      expiresMs: number;
    },
  ): PushMessage {
    const by = pushClock(d, a.expiresMs);
    return a.call
      ? {
          title: tagged(d, `${a.name} wants to call ${a.call.side === "up" ? "Up" : "Down"}`),
          body: `${usd(d, a.call.stakeUsd)} · ${a.call.asset} ${pushClock(d, a.call.startMs)} · answer by ${by}`,
          url: `/agents/${a.agentId}?ask=${a.askId}`,
          tag: `ask-${a.askId}`,
          ask: { agentId: a.agentId, askId: a.askId },
        }
      : {
          title: tagged(d, `${a.name} wants to act`),
          body: `${d.hideAmounts ? a.summary.replace(/\$[\d,.]+/g, HIDDEN) : a.summary} · answer by ${by}`,
          url: `/agents/${a.agentId}?ask=${a.askId}`,
          tag: `ask-${a.askId}`,
          ask: { agentId: a.agentId, askId: a.askId },
        };
  },

  /** "Borrow position at risk" · "Health 1.18 · guardian repaying $3.00" or "· approve the top-up". */
  guardian(
    d: PushDevice,
    g: { agentId: string; health: number; acting: { verb: "repaying" | "adding"; usd: number } | null },
  ): PushMessage {
    const what = g.acting
      ? `guardian ${g.acting.verb} ${usd(d, g.acting.usd)}`
      : "the guardian can't cover it · approve the top-up";
    return {
      title: tagged(d, "Borrow position at risk"),
      body: `Health ${g.health.toFixed(2)} · ${what}`,
      url: `/borrow?position=mine`,
      tag: `guardian-${g.agentId}`,
      critical: true,
    };
  },

  /** "Treasury needs your signature" · "Swap 2,000 HBAR to USDC · expires Sat 12:00". */
  treasurySign(
    d: PushDevice,
    p: { path: string; proposalId: string; what: string; expiresMs: number },
  ): PushMessage {
    return {
      title: tagged(d, "Treasury needs your signature"),
      body: `${d.hideAmounts ? p.what.replace(/[\d,.]+ (HBAR|USDC)/g, `${HIDDEN} $1`) : p.what} · expires ${pushDay(d, p.expiresMs)}`,
      url: p.path,
      tag: `treasury-${p.proposalId}`,
    };
  },

  /** "Treasury swap executed" · what ran. */
  treasuryDone(d: PushDevice, p: { path: string; proposalId: string; what: string }): PushMessage {
    return {
      title: tagged(d, "Treasury proposal executed"),
      body: d.hideAmounts ? p.what.replace(/[\d,.]+ (HBAR|USDC)/g, `${HIDDEN} $1`) : p.what,
      url: p.path,
      tag: `treasury-${p.proposalId}`,
    };
  },

  /** "{agent} stopped: budget used" · why, in its own decision's words. */
  blocked(d: PushDevice, b: { agentId: string; name: string; cause: string; why: string }): PushMessage {
    return {
      title: tagged(d, `${b.name} stopped: ${b.cause}`),
      body: d.hideAmounts ? b.why.replace(/\$[\d,.]+/g, HIDDEN) : b.why,
      url: `/agents/${b.agentId}?tab=rules#limits`,
      tag: `blocked-${b.agentId}`,
    };
  },

  /** "BTC 12:10 · Up won" · "$1.90 paid to your wallet" (or lost, or voided with the stake back). */
  result(
    d: PushDevice,
    r: {
      asset: string;
      cadence: string;
      startMs: number;
      upWon: boolean | null;
      outcome: "paid" | "claimable" | "lost" | "refunded";
      amountUsd: number;
      roundPath: string;
    },
  ): PushMessage {
    const head = `${r.asset} ${pushClock(d, r.startMs)}`;
    const body =
      r.outcome === "paid"
        ? `${usd(d, r.amountUsd)} paid to your wallet`
        : r.outcome === "claimable"
          ? `${usd(d, r.amountUsd)} waiting · collect it in Portfolio`
          : r.outcome === "refunded"
            ? `Voided · ${usd(d, r.amountUsd)} back to your wallet`
            : `Your call lost ${usd(d, r.amountUsd)}`;
    return {
      title: tagged(d, r.upWon === null ? `${head} · voided` : `${head} · ${r.upWon ? "Up" : "Down"} won`),
      body,
      url: r.roundPath,
      tag: `result-${r.roundPath}`,
    };
  },

  /** "$3.80 to collect". */
  winnings(d: PushDevice, w: { usd: number; rounds: number }): PushMessage {
    return {
      title: tagged(d, d.hideAmounts ? "Winnings to collect" : `${usd(d, w.usd)} to collect`),
      body:
        w.rounds === 1
          ? "One round won · Collect in Portfolio"
          : `${w.rounds} rounds won · Collect all in Portfolio`,
      url: "/portfolio?collect=all",
      tag: "winnings",
    };
  },

  /** "Your week" · "Kumo +4.2%, rank #7". */
  weekly(
    d: PushDevice,
    w: { lines: { name: string; pct: number | null; rank: number | null }[] },
  ): PushMessage {
    const line = (l: { name: string; pct: number | null; rank: number | null }) =>
      [
        l.name,
        l.pct === null ? "no calls" : `${l.pct >= 0 ? "+" : ""}${l.pct.toFixed(1)}%`,
        l.rank === null ? null : `rank #${l.rank}`,
      ]
        .filter(Boolean)
        .join(" ");
    return {
      title: tagged(d, "Your week"),
      body: w.lines.slice(0, 3).map(line).join(" · "),
      url: "/agents?tab=yours",
      tag: "weekly",
    };
  },
};
