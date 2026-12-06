import { randomUUID } from "node:crypto";
import type { ChatTurn } from "@kakehiki/agents/talk";
import {
  type Asset,
  type Cadence,
  condition,
  type Network,
  parseUtterance,
  type VoiceAct,
  type VoiceIntent,
  type VoiceWrite,
} from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { and, eq, gt, sql } from "drizzle-orm";
import { HOME } from "@/copy/agents";
import { VOICE_COPY as V, voiceLabel } from "@/copy/voice";
import { moveLine } from "@/treasury/model";
import { answerAsk, controlAgent, editMemory, isRefusal } from "../agent-actions";
import { readAsks } from "../agents";
import { askAgent } from "../ask";
import { db } from "../db";
import { answerFact, borrowOf } from "./facts";
import { chooseTarget, talkableAgents } from "./target";
import type { VoiceWho } from "./who";

type AgentRow = typeof schema.agents.$inferSelect;

/**
 * One turn of the conversation, spoken or typed (flows/voice.md "Rules"): what was said is read into an intent
 * (packages/core `parseUtterance`), then answered from server state (a fact), turned into a card the person
 * confirms on screen (a write: never run from speech, D10), done at once when it moves no money (an act), or put to
 * the agent's own brain (a question) under the same limits and cost log as "Ask {name}".
 */

/** How a card's Confirm reaches the screen's own flow: open a page seeded with the action, or a click-confirmed call. */
export type Handoff =
  /** `href` is Confirm's (the filled form, or its review); `change` opens it to edit, when that's somewhere else. */
  | { type: "go"; href: string; change?: string }
  | { type: "post"; url: string; method: "POST" | "PATCH"; body: Record<string, unknown> }
  | { type: "network"; net: Network };

export interface VoiceCard {
  id: string;
  kind: VoiceWrite["kind"];
  net: Network;
  /** The action read back. */
  title: string;
  /** A second line: who signs, or what's missing. */
  line: string | null;
  /**
   * The money it moves, drawn as the card's figure with its token's logo, over `action`: the title without the amount
   * (the title stays whole, as it's read back aloud). Null when no amount was heard.
   */
  figure: { amount: number; token: "USDC" | "HBAR"; action: string } | null;
  handoff: Handoff;
  state: "waiting" | "done" | "cancelled" | "failed";
  result: string | null;
  href: string | null;
  atMs: number;
}

export interface TurnContext {
  who: VoiceWho;
  /** The agent whose page is on screen, if any. */
  onScreen: string | null;
  hideAmounts: boolean;
  /** The last few turns of this conversation, for the agent's brain. */
  history: ChatTurn[];
}

/** One quiet link under an answer, to where its subject lives. */
export interface VoiceLink {
  href: string;
  label: string;
}

export interface TurnResult {
  /** What voice says, spoken as written. */
  say: string;
  /**
   * What the conversation writes, when it isn't `say`: a turn with a card writes only what the card doesn't (the card
   * reads the action back; "press Confirm" is only spoken), so "" writes nothing.
   */
  show: string | null;
  link: VoiceLink | null;
  card: VoiceCard | null;
  /** Something the page does at once (switch network, refresh what an action changed). */
  client: { type: "network"; net: Network } | { type: "refresh" } | null;
  /** A refusal's fix, as the graph writes it, for the panel's button. */
  fix: string | null;
  fixCopy: string | null;
  detail: Record<string, unknown>;
}

const reply = (
  say: string,
  detail: Record<string, unknown>,
  extra: Partial<TurnResult> = {},
): TurnResult => ({
  say,
  show: null,
  link: null,
  card: null,
  client: null,
  fix: null,
  fixCopy: null,
  detail,
  ...extra,
});

/** Read what was said, with the person's agents' names, and say what the panel shows while it works. */
export async function planTurn(said: string, who: VoiceWho): Promise<{ intent: VoiceIntent; label: string }> {
  const agents = await talkableAgents(who);
  const intent = parseUtterance(
    said,
    agents.map((a) => a.name),
  );
  return { intent, label: voiceLabel(intent) };
}

export async function runTurn(said: string, intent: VoiceIntent, ctx: TurnContext): Promise<TurnResult> {
  switch (intent.type) {
    case "fact": {
      const a = await answerFact(intent.fact, ctx.who, {
        onScreen: ctx.onScreen,
        hideAmounts: ctx.hideAmounts,
      });
      return reply(a.say, a.detail, { fix: a.fix ?? null, fixCopy: a.fixCopy ?? null, link: a.link ?? null });
    }
    case "write":
      return writeCard(intent.write, ctx);
    case "act":
      return act(intent.act, ctx);
    case "ask":
      return ask(said, intent.agent, ctx);
  }
}

/** The person's own agent the turn is about, or what to say instead. */
async function ownTarget(named: string | null, ctx: TurnContext): Promise<AgentRow | TurnResult> {
  const agents = await talkableAgents(ctx.who);
  const target = chooseTarget(named, ctx.onScreen, agents);
  if ("ask" in target) return reply(target.ask, { asked: "which" });
  if ("none" in target) return reply(V.said.noAgents, { none: true });
  const row = target.agent;
  if (row.isHouse || !ctx.who.owners.some((o) => o.net === row.net && o.accountId === row.ownerAccount))
    return row.ownerAccount === ctx.who.reader?.accountId && !row.isHouse
      ? reply(HOME.refused["sign-in-needed"] ?? "", { refused: "sign-in-needed", agentId: row.id })
      : reply(V.said.notYours(row.name), { refused: "not-owner", agentId: row.id });
  return row;
}

const isRow = (x: AgentRow | TurnResult): x is AgentRow => "ownerAccount" in x;

function card(
  kind: VoiceWrite["kind"],
  net: Network,
  title: string,
  line: string | null,
  handoff: Handoff,
  figure: VoiceCard["figure"] = null,
): VoiceCard {
  return {
    id: randomUUID(),
    kind,
    net,
    title,
    line,
    figure,
    handoff,
    state: "waiting",
    result: null,
    href: null,
    atMs: Date.now(),
  };
}

const usdc = (amount: number | null | undefined, action: string): VoiceCard["figure"] =>
  amount ? { amount, token: "USDC", action } : null;

const withCard = (c: VoiceCard): TurnResult =>
  reply(`${c.title}. ${V.said.onScreen}.`, { card: c.kind, cardId: c.id }, { card: c, show: "" });

const query = (params: Record<string, string | number | boolean | null | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== null && v !== undefined && v !== false) q.set(k, String(v));
  return q.toString();
};

async function writeCard(w: VoiceWrite, ctx: TurnContext): Promise<TurnResult> {
  const net = ctx.who.net;
  if (w.kind === "mainnet") {
    if (net === "mainnet") return reply(V.said.alreadyMainnet, { act: "mainnet", already: true });
    return withCard(card("mainnet", net, V.cards.mainnet, null, { type: "network", net: "mainnet" }));
  }
  if (!ctx.who.reader) {
    const c = condition("no-account", net);
    return reply(
      c.copy.replace(/ · /g, ". "),
      { refused: "no-account" },
      { fix: "connect", fixCopy: c.fixCopy },
    );
  }
  switch (w.kind) {
    case "call": {
      const asset: Asset | null = w.asset;
      const cadence: Cadence = w.cadence ?? "5m";
      const missing = !asset || !w.side || !w.usd;
      const ticket = asset ? `/markets/${asset.toLowerCase()}/${cadence}` : "/markets";
      const filled = asset ? { side: w.side, usd: w.usd } : { cadence };
      return withCard(
        card(
          "call",
          net,
          V.cards.call(asset, w.side, w.usd, cadence, net),
          missing ? V.cards.callMissing : V.cards.signs,
          {
            type: "go",
            // Confirm opens the review once the ticket can take it; Change leaves the ticket open to edit.
            href: `${ticket}?${query({ ...filled, review: missing ? null : 1 })}`,
            change: `${ticket}?${query(filled)}`,
          },
          usdc(w.usd, V.cards.call(asset, w.side, null, cadence, net)),
        ),
      );
    }
    case "repay": {
      // The card reads back what will really be repaid: never more than is owed, and nothing when nothing is.
      const owed = await borrowOf(ctx.who)
        .then((v) => v?.position?.debtUsd ?? 0)
        .catch(() => null);
      if (owed !== null && owed <= 0) return reply(V.said.noLoan(net), { refused: "no-debt" });
      const all = w.all || (owed !== null && w.usd !== null && w.usd >= owed);
      const c = card(
        "repay",
        net,
        V.cards.repay(all ? owed : w.usd, all, net, ctx.hideAmounts),
        V.cards.signs,
        {
          type: "go",
          href: `/borrow?${query({ do: "repay", usd: all ? null : w.usd, all })}`,
          // Change: the same repay with the amount field focused and nothing chosen for it but what was heard.
          change: `/borrow?${query({ do: "repay", usd: w.usd, edit: 1 })}`,
        },
        usdc(all ? owed : w.usd, V.cards.repay(null, all, net)),
      );
      if (all && !w.all && owed !== null && !ctx.hideAmounts)
        return reply(
          `${V.said.repayCapped(owed)} ${c.title}. ${V.said.onScreen}.`,
          { card: c.kind, cardId: c.id, capped: true },
          { card: c, show: V.said.repayCapped(owed) },
        );
      return withCard(c);
    }
    case "top-up":
      return withCard(
        card(
          "top-up",
          net,
          V.cards.topUp(w.hbar, net),
          V.cards.signs,
          {
            type: "go",
            href: `/borrow?${query({ do: "add", hbar: w.hbar })}`,
            change: `/borrow?${query({ do: "add", hbar: w.hbar, edit: 1 })}`,
          },
          w.hbar ? { amount: w.hbar, token: "HBAR", action: V.cards.topUp(null, net) } : null,
        ),
      );
    case "treasury-sign": {
      const waiting = await waitingForMe(ctx.who);
      const first = waiting[0];
      if (!first) return reply(V.said.nothingToSign, { card: "treasury-sign", none: true });
      return withCard(
        card("treasury-sign", net, V.cards.treasurySign(first.name, moveLine(first.move)), V.cards.signs, {
          type: "go",
          href: `/treasury/${first.accountId}/${first.scheduleId}`,
          change: `/treasury/${first.accountId}`,
        }),
      );
    }
    default: {
      const row = await ownTarget(w.agent, ctx);
      if (!isRow(row)) return row;
      const home = `/agents/${row.id}`;
      switch (w.kind) {
        case "budget":
          return withCard(
            card(
              "budget",
              net,
              V.cards.budget(row.name, w.usd),
              V.cards.signs,
              {
                type: "go",
                href: `${home}?${query({ tab: "rules", do: "budget", usd: w.usd })}`,
                change: `${home}?tab=rules#limits`,
              },
              usdc(w.usd, V.cards.budget(row.name, null)),
            ),
          );
        case "autonomy":
          return withCard(
            card("autonomy", net, V.cards.autonomy(row.name, w.autonomy), V.cards.noSign, {
              type: w.autonomy ? "post" : "go",
              ...(w.autonomy
                ? {
                    url: `/api/agents/${row.id}`,
                    method: "PATCH",
                    body: { action: "autonomy", autonomy: w.autonomy },
                  }
                : { href: `${home}?tab=settings` }),
            } as Handoff),
          );
        case "delete":
          return withCard(
            card("delete", net, V.cards.delete(row.name), null, {
              type: "go",
              href: `${home}?do=delete`,
              change: `${home}?tab=settings`,
            }),
          );
        case "resume":
          return withCard(
            card("resume", net, V.cards.resume(row.name), V.cards.noSign, {
              type: "post",
              url: `/api/agents/${row.id}`,
              method: "PATCH",
              body: { action: "resume" },
            }),
          );
        case "approve-ask": {
          const asks = (await readAsks([row.id])).filter(
            (a) => a.state === "waiting" && a.expiresAtMs > Date.now(),
          );
          const first = asks[0];
          if (!first) return reply(V.said.noAsk(row.name), { card: "approve-ask", none: true });
          return withCard(
            card("approve-ask", net, V.cards.approveAsk(row.name, first.summary), V.cards.noSign, {
              type: "post",
              url: `/api/agents/${row.id}/asks/${first.id}`,
              method: "POST",
              body: { answer: "approve", on: "voice" },
            }),
          );
        }
      }
    }
  }
  return reply(V.said.help, { unknown: true });
}

/** Waiting proposals in the person's treasuries that their account hasn't signed, newest first. */
async function waitingForMe(who: VoiceWho) {
  if (!who.reader) return [];
  const account = who.reader.accountId;
  const rows = await db()
    .select({ p: schema.treasuryProposals, t: schema.treasuries })
    .from(schema.treasuryProposals)
    .innerJoin(schema.treasuries, eq(schema.treasuries.id, schema.treasuryProposals.treasuryId))
    .where(
      and(
        eq(schema.treasuryProposals.net, who.net),
        eq(schema.treasuryProposals.state, "waiting"),
        gt(schema.treasuryProposals.expiresAt, new Date()),
        sql`${schema.treasuries.owners} @> ${JSON.stringify([{ accountId: account }])}::jsonb`,
      ),
    )
    .orderBy(sql`${schema.treasuryProposals.createdAt} desc`)
    .limit(10);
  return rows
    .filter(({ p }) => !p.signers.some((s) => s.accountId === account))
    .map(({ p, t }) => ({ name: t.name, accountId: t.accountId, scheduleId: p.scheduleId, move: p.move }));
}

async function act(a: VoiceAct, ctx: TurnContext): Promise<TurnResult> {
  if (a.kind === "testnet") {
    if (ctx.who.net === "testnet") return reply(V.said.alreadyTestnet, { act: "testnet", already: true });
    return reply(V.said.testnet, { act: "testnet" }, { client: { type: "network", net: "testnet" } });
  }
  const row = await ownTarget(a.agent, ctx);
  if (!isRow(row)) return row;
  const known = ctx.who.owners;
  const refused = (error: string) =>
    reply((HOME.refused as Record<string, string>)[error] ?? V.errors["bad-request"] ?? error, {
      act: a.kind,
      refused: error,
      agentId: row.id,
    });
  switch (a.kind) {
    case "pause":
    case "check": {
      const done = await controlAgent(row, { action: a.kind }, known);
      if (isRefusal(done)) return refused(done.error);
      return reply(
        a.kind === "pause" ? V.said.paused(row.name) : V.said.checking(row.name),
        {
          act: a.kind,
          agentId: row.id,
        },
        { client: { type: "refresh" } },
      );
    }
    case "teach": {
      const done = await editMemory(row, { action: "teach", text: a.text.slice(0, 280) }, known);
      if (isRefusal(done)) return refused(done.error);
      return reply(
        V.said.taught(row.name),
        { act: "teach", agentId: row.id },
        { client: { type: "refresh" } },
      );
    }
    case "decline-ask": {
      const asks = (await readAsks([row.id])).filter(
        (x) => x.state === "waiting" && x.expiresAtMs > Date.now(),
      );
      const first = asks[0];
      if (!first) return reply(V.said.noAsk(row.name), { act: "decline-ask", none: true });
      const done = await answerAsk(row, first.id, "decline", "voice", known);
      if (isRefusal(done)) return refused(done.error);
      return reply(
        V.said.declined(row.name),
        { act: "decline-ask", agentId: row.id, askId: first.id },
        {
          client: { type: "refresh" },
        },
      );
    }
  }
}

/** A question that needs judgment: the agent's own brain, from its records, under its thinking limits. */
async function ask(said: string, named: string | null, ctx: TurnContext): Promise<TurnResult> {
  const agents = await talkableAgents(ctx.who);
  const target = chooseTarget(named, ctx.onScreen, agents);
  if ("ask" in target) return reply(target.ask, { asked: "which" });
  if ("none" in target) return reply(V.said.help, { help: true });
  const row = target.agent;
  const owner = ctx.who.owners.find((o) => o.net === row.net && o.accountId === row.ownerAccount) ?? null;
  const result = await askAgent(row, said, ctx.history, { owner, rateKey: ctx.who.ipHash, on: "voice" });
  if ("error" in result) {
    const copy =
      (HOME.askAgent.refused as Record<string, string>)[result.error] ?? V.errors["voice-down"] ?? "";
    return reply(copy, { ask: row.id, refused: result.error });
  }
  return reply(result.text, { ask: row.id, costUsd: result.costUsd, agent: row.name });
}
