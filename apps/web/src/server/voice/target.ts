import { schema } from "@kakehiki/db";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import type { VoiceWho } from "./who";

type AgentRow = typeof schema.agents.$inferSelect;

/** The agents this person may talk about: their own on this network, and the House's (anyone may ask the House). */
export async function talkableAgents(who: VoiceWho): Promise<AgentRow[]> {
  const rows = await db()
    .select()
    .from(schema.agents)
    .where(and(eq(schema.agents.net, who.net), isNull(schema.agents.deletedAt)));
  return rows.filter((r) => r.isHouse || (who.account !== null && r.ownerAccount === who.account.accountId));
}

export type Target = { agent: AgentRow } | { ask: string } | { none: true };

/**
 * Which agent a question is about (flows/voice.md "Choosing the target"): the one named, then the one on screen, then
 * the only one of the person's own; otherwise ask which. The House counts only when named or on screen.
 */
export function chooseTarget(
  named: string | null,
  onScreen: string | null,
  agents: readonly AgentRow[],
): Target {
  if (named) {
    const hit = agents.find((a) => a.name.toLowerCase() === named.toLowerCase());
    if (hit) return { agent: hit };
  }
  if (onScreen) {
    const hit = agents.find((a) => a.id === onScreen);
    if (hit) return { agent: hit };
  }
  const own = agents.filter((a) => !a.isHouse);
  if (own.length === 1 && own[0]) return { agent: own[0] };
  if (own.length > 1) {
    const names = own.slice(0, 3).map((a) => a.name);
    const list =
      names.length === 2
        ? `${names[0]} or ${names[1]}`
        : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
    return { ask: `Which agent: ${list}?` };
  }
  return { none: true };
}
