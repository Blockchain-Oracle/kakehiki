import { type EntityId, type Network, VOICE } from "@kakehiki/core";
import { schema, testAccountByAccountId } from "@kakehiki/db";
import { and, eq, gte, isNull, or, sql } from "drizzle-orm";
import { db } from "../db";
import { ipHash } from "../requester";
import { type Owner, owners } from "../session";

/** Who is talking: the accounts this browser has proven, the one on screen, and which daily allowance applies. */
export interface VoiceWho {
  net: Network;
  /** Every account this browser has proven (the sideband answers outside a request, so they're kept here). */
  owners: Owner[];
  /** The account the page has active on this network, when the browser has proven it. */
  account: Owner | null;
  who: "wallet" | "test" | "visitor";
  ipHash: string;
}

export async function whoIsTalking(request: Request, net: Network, account: string | null): Promise<VoiceWho> {
  const proven = await owners();
  const active = proven.find((o) => o.net === net && o.accountId === account) ?? null;
  let who: VoiceWho["who"] = "visitor";
  if (active) {
    const test = await testAccountByAccountId(db(), net, active.accountId as EntityId).catch(() => null);
    who = test ? "test" : "wallet";
  }
  return { net, owners: proven, account: active, who, ipHash: ipHash(request) };
}

/** Seconds talked today (UTC) by this account, or by this address when it's a visitor, and the day's allowance. */
export async function voiceToday(who: VoiceWho, nowMs = Date.now()): Promise<{ usedS: number; limitS: number }> {
  const dayStart = new Date(new Date(nowMs).toISOString().slice(0, 10));
  const limitS = VOICE.minutesPerDay[who.who] * 60;
  const mine = who.account
    ? and(eq(schema.voiceCalls.net, who.net), eq(schema.voiceCalls.account, who.account.accountId))
    : and(isNull(schema.voiceCalls.account), eq(schema.voiceCalls.ipHash, who.ipHash));
  const [row] = await db()
    .select({
      // A call still open counts up to now.
      used: sql<number>`coalesce(sum(case when ${schema.voiceCalls.endedAt} is null then least(extract(epoch from (now() - ${schema.voiceCalls.startedAt})), ${VOICE.maxCallS}) else ${schema.voiceCalls.seconds} end), 0)::int`,
    })
    .from(schema.voiceCalls)
    .where(and(mine, or(gte(schema.voiceCalls.startedAt, dayStart), isNull(schema.voiceCalls.endedAt))));
  return { usedS: row?.used ?? 0, limitS };
}
