import {
  ASSETS,
  type Asset,
  type Cadence,
  CONDITIONS,
  condition,
  currentDeployment,
  type EntityId,
  type ExplainTopic,
  entityIdToEvmAddress,
  NETWORK_CONFIG,
  type Network,
  type VoiceFact,
} from "@kakehiki/core";
import { latestPrices, myPositions } from "@kakehiki/db";
import { walletBalances } from "@kakehiki/hedera";
import type { Hex } from "viem";
import { decisionTitle } from "@/agents/format";
import { BORROW_FMT } from "@/copy/borrow";
import { VOICE_COPY } from "@/copy/voice";
import { formatHbar, formatUsdRounded } from "@/format";
import { formatPrice } from "@/markets/format";
import { readDecisions, statsFor } from "../agents";
import { readBorrow } from "../borrow";
import { db } from "../db";
import { toDollars } from "../live-hub";
import { chooseTarget, talkableAgents } from "./target";
import type { VoiceWho } from "./who";

/**
 * Facts answered from server state with no model call (D29): the same reads the screens draw from, in the same
 * formats, so the caption and the page agree to the cent. Each answer is one or two short sentences for GPT-Live to
 * say as written; the readback guard checks what was spoken against `say`.
 */
export interface FactAnswer {
  say: string;
  /** Where the answer's subject lives, as one quiet link under it. */
  link?: { href: string; label: string } | null;
  /** A refusal's fix, as the graph writes it ("connect", "step:…"), for the panel's button. */
  fix?: string | null;
  fixCopy?: string | null;
  detail: Record<string, unknown>;
}

const NET_WORD: Record<Network, string> = { testnet: " on testnet", mainnet: "" };
const HIDDEN_SAY = "Amounts are hidden in your settings, so I won't say them";

function answer(say: string, detail: Record<string, unknown>, link: FactAnswer["link"] = null): FactAnswer {
  return { say, detail, link };
}

const L = VOICE_COPY.links;
/** Where each "how does it work" answer goes on: the page that shows it, at its section. */
const EXPLAIN_LINK = {
  round: (cadence: Cadence | null) => ({
    href: `/markets/btc/${cadence ?? "5m"}?tab=about#series-history`,
    label: L.round,
  }),
  guardian: () => ({ href: "/borrow#guardian", label: L.guardian }),
  treasury: () => ({ href: "/treasury", label: L.treasury }),
  records: () => ({ href: "/house?tab=decisions#house-records", label: L.records }),
  network: () => ({ href: "?panel=network", label: L.network }),
  house: () => ({ href: "/house", label: L.house }),
  agents: () => ({ href: "/agents", label: L.agents }),
} satisfies Record<ExplainTopic, (cadence: Cadence | null) => { href: string; label: string }>;

function refusal(
  id: Parameters<typeof condition>[0],
  net: Network,
  vars: Record<string, string> = {},
): FactAnswer {
  // biome-ignore lint/suspicious/noExplicitAny: each id's own vars
  const c = (condition as any)(id, net, vars) as ReturnType<typeof condition>;
  return {
    say: c.copy.replace(/ · /g, ". "),
    fix: (CONDITIONS[id] as { fix?: string | null }).fix ?? null,
    fixCopy: c.fixCopy,
    detail: { refused: id },
  };
}

function ago(ms: number, nowMs: number): string {
  const s = Math.max(0, Math.round((nowMs - ms) / 1000));
  if (s < 90) return `${s} seconds ago`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  return h < 36 ? `${h} hours ago` : `${Math.round(h / 24)} days ago`;
}

/** The person's loan and its guardian, as the Borrow screen reads them (null without an account). */
export async function borrowOf(
  who: VoiceWho,
  nowMs = Date.now(),
): Promise<Awaited<ReturnType<typeof readBorrow>> | null> {
  if (!who.reader) return null;
  const owner = (who.reader.evmAddress ?? entityIdToEvmAddress(who.reader.accountId as EntityId)) as Hex;
  return readBorrow(who.net, owner, nowMs);
}

/** The account's EVM alias and long-zero address, lowercase: an account can sign as either. */
function addressesOf(who: VoiceWho): string[] {
  if (!who.reader) return [];
  const out = [entityIdToEvmAddress(who.reader.accountId as EntityId).toLowerCase()];
  if (who.reader.evmAddress) out.push(who.reader.evmAddress.toLowerCase());
  return [...new Set(out)];
}

export async function priceNow(net: Network, asset: Asset): Promise<{ price: number; ms: number } | null> {
  const rows = await latestPrices(db(), net);
  const row = rows.find((r) => r.asset === asset);
  return row ? { price: toDollars(row.price, row.decimals), ms: row.ms } : null;
}

export async function answerFact(
  fact: VoiceFact,
  who: VoiceWho,
  opts: { onScreen: string | null; hideAmounts: boolean; nowMs?: number },
): Promise<FactAnswer> {
  const nowMs = opts.nowMs ?? Date.now();
  const net = who.net;
  switch (fact.kind) {
    case "explain": {
      const line = VOICE_COPY.explain[fact.topic];
      return answer(
        typeof line === "function" ? line(fact.cadence) : line,
        { fact: "explain", topic: fact.topic },
        EXPLAIN_LINK[fact.topic](fact.cadence),
      );
    }
    case "price": {
      const p = await priceNow(net, fact.asset);
      if (!p) return refusal("oracle-stale", net, { asset: fact.asset });
      const stale = nowMs - p.ms > 60_000 ? `, as of ${ago(p.ms, nowMs)}` : "";
      return answer(
        `${fact.asset} is ${formatPrice(p.price)} on the Supra oracle${NET_WORD[net]}${stale}.`,
        { fact: "price", asset: fact.asset, price: p.price, ms: p.ms },
        { href: `/markets/${fact.asset.toLowerCase()}/5m`, label: L.price(fact.asset) },
      );
    }
    case "balance": {
      if (!who.reader) return refusal("no-account", net);
      if (opts.hideAmounts) return answer(`${HIDDEN_SAY}.`, { fact: "balance", hidden: true });
      const [b, hbar] = await Promise.all([
        walletBalances(net, who.reader.accountId as EntityId),
        priceNow(net, "HBAR"),
      ]);
      if (!b) return refusal("account-not-created", net);
      const usdc = (b.tokens.get(NETWORK_CONFIG[net].usdc) ?? 0) / 1e6;
      const hbarAmount = b.tinybars / 1e8;
      const hbarUsd = hbar ? ` (${formatUsdRounded(hbarAmount * hbar.price)})` : "";
      return answer(
        `You have ${formatHbar(BigInt(b.tinybars))} HBAR${hbarUsd} and ${usdc.toFixed(2)} USDC${NET_WORD[net]}.`,
        { fact: "balance", tinybars: b.tinybars, usdc },
        { href: "/portfolio", label: L.balance },
      );
    }
    case "positions": {
      if (!who.reader) return refusal("no-account", net);
      const version = currentDeployment(net)?.version;
      if (!version)
        return answer(`Rounds aren't open${NET_WORD[net]} yet.`, { fact: "positions", none: true });
      const rows = await myPositions(db(), net, version, addressesOf(who), {
        sinceMs: nowMs - 24 * 3600_000,
        limit: 50,
      });
      const open = rows.filter((r) => r.status === "open");
      const collect = rows.filter((r) => r.status === "claimable");
      if (open.length === 0 && collect.length === 0)
        return answer(`You have no open calls${NET_WORD[net]}.`, { fact: "positions", open: 0 });
      const parts = open.slice(0, 3).map((r) => {
        const stake = opts.hideAmounts ? "" : ` for ${formatUsdRounded(Number(r.stake) / 1e6)}`;
        const ends =
          r.endMs > nowMs ? `, ending in ${Math.max(1, Math.round((r.endMs - nowMs) / 60_000))} minutes` : "";
        return `${r.asset} ${r.side}${stake}${ends}`;
      });
      const more = open.length > 3 ? ` and ${open.length - 3} more` : "";
      const collectLine = collect.length
        ? ` ${collect.length} call${collect.length === 1 ? "" : "s"} ready to collect.`
        : "";
      const lead =
        open.length === 0
          ? "No open calls."
          : `${open.length} open call${open.length === 1 ? "" : "s"}: ${parts.join("; ")}${more}.`;
      return answer(
        `${lead}${collectLine}`,
        { fact: "positions", open: open.length, collect: collect.length },
        { href: "/portfolio/calls", label: L.positions },
      );
    }
    case "guardian": {
      const view = await borrowOf(who, nowMs);
      if (!view) return refusal("no-account", net);
      if (!view.position || (view.position.debtUsd <= 0 && view.position.collateralHbar <= 0))
        return refusal("guardian-no-position", net);
      const p = view.position;
      // The Borrow screen's own formats, so the caption and the screen agree to the cent.
      const health =
        p.health !== null ? `Your loan's health is ${BORROW_FMT.health(p.health)}` : "Your loan has no debt";
      const money = opts.hideAmounts
        ? ` (${HIDDEN_SAY.toLowerCase()})`
        : `: you owe ${BORROW_FMT.usd(p.debtUsd)} against ${BORROW_FMT.hbar(p.collateralHbar)}`;
      const guard = view.guardian
        ? view.guard
          ? ` ${view.guardian.name} guards it: it repays when health drops under ${view.guard.trigger.toFixed(2)}, back to ${view.guard.target.toFixed(2)}${opts.hideAmounts ? "" : `, with ${BORROW_FMT.usd(view.guard.budgetLeftUsd)} of its budget left`}.`
          : ` ${view.guardian.name} is set to guard it but its guard isn't on Hedera.`
        : " No guardian is watching it.";
      return answer(
        `${health}${money}${NET_WORD[net]}.${guard}`,
        {
          fact: "guardian",
          health: p.health,
          debtUsd: p.debtUsd,
          collateralHbar: p.collateralHbar,
          guardian: view.guardian?.id ?? null,
        },
        { href: "/portfolio/borrow", label: L.loan },
      );
    }
    case "agent-status":
    case "agent-last": {
      const agents = await talkableAgents(who);
      const target = chooseTarget(fact.agent, opts.onScreen, agents);
      if ("ask" in target) return answer(target.ask, { fact: fact.kind, asked: true });
      if ("none" in target)
        return who.reader
          ? answer("You have no agents yet. Make one from Agents.", { fact: fact.kind, none: true })
          : refusal("no-account", net);
      const row = target.agent;
      if (fact.kind === "agent-last") {
        const [d] = await readDecisions(row.id, { limit: 1 });
        if (!d)
          return answer(`${row.name} hasn't decided anything yet.`, { fact: "agent-last", agentId: row.id });
        const why = d.why.length > 220 ? `${d.why.slice(0, 217).replace(/\s+\S*$/, "")}…` : d.why;
        return answer(
          `${row.name}'s last decision, ${ago(d.atMs, nowMs)}: ${decisionTitle(d)}. ${why}`,
          { fact: "agent-last", agentId: row.id, n: d.n },
          { href: `/agents/${row.id}?tab=decisions`, label: L.agent(row.name) },
        );
      }
      const stats = (await statsFor([row], "season")).get(row.id);
      const state =
        row.state === "active" ? "is running" : row.state === "paused" ? "is paused" : `is ${row.state}`;
      const autonomy =
        row.kind === "treasury"
          ? "proposes for its owners to sign"
          : row.autonomy === "auto"
            ? "acts on its own"
            : row.autonomy === "ask"
              ? "asks you first"
              : "only watches";
      const season = stats
        ? ` ${stats.decisions} decision${stats.decisions === 1 ? "" : "s"} this season${
            stats.returnPct !== null && !opts.hideAmounts && row.kind === "news_trader"
              ? `, return ${stats.returnPct >= 0 ? "+" : "−"}${Math.abs(stats.returnPct * 100).toFixed(1)}%`
              : ""
          }${stats.lastActiveMs ? `, last active ${ago(stats.lastActiveMs, nowMs)}` : ""}.`
        : "";
      return answer(
        `${row.name} ${state} and ${autonomy}${NET_WORD[net]}.${season}`,
        { fact: "agent-status", agentId: row.id },
        { href: `/agents/${row.id}`, label: L.agent(row.name) },
      );
    }
  }
}

export const VOICE_ASSETS = ASSETS;
