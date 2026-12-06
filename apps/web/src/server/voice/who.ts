import { type EntityId, type Network, VOICE } from "@kakehiki/core";
import { schema, testAccountByAccountId } from "@kakehiki/db";
import { accountInfo } from "@kakehiki/hedera";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { db } from "../db";
import { ipHash } from "../requester";
import { type Owner, owners } from "../session";

/** Who is talking: the accounts this browser has proven, the one on screen, and which daily allowance applies. */
export interface VoiceWho {
  net: Network;
  /** Every account this browser has proven (the sideband answers outside a request, so they're kept here). */
  owners: Owner[];
  /** The account the page has active on this network, when the browser has proven it: writes and agent control. */
  account: Owner | null;
  /**
   * The account voice reads public facts for (balance, calls, a loan): the proven one, or the page's active account
   * before it signs in, since the mirror shows anyone those.
   */
  reader: Owner | null;
  who: "wallet" | "test" | "visitor";
  ipHash: string;
}

export async function whoIsTalking(
  request: Request,
  net: Network,
  account: string | null,
): Promise<VoiceWho> {
  const proven = await owners();
  const active = proven.find((o) => o.net === net && o.accountId === account) ?? null;
  let who: VoiceWho["who"] = "visitor";
  if (active) {
    const test = await testAccountByAccountId(db(), net, active.accountId as EntityId).catch(() => null);
    who = test ? "test" : "wallet";
  }
  let reader: Owner | null = active;
  if (!reader && account && /^0\.0\.\d+$/.test(account)) {
    const info = await accountInfo(net, account as EntityId).catch(() => null);
    if (info) reader = { net, accountId: account as EntityId, evmAddress: info.evmAddress };
  }
  return { net, owners: proven, account: active, reader, who, ipHash: ipHash(request) };
}

/**
 * Seconds talked today (UTC) by this account, or by this address when it's a visitor, and the day's allowance. Every
 * call's `seconds` is a checkpoint the live call writes every few seconds (calls.ts), so an open call counts what it
 * has used so far and a call whose tab vanished counts up to its last checkpoint, never "until now" forever.
 */
export async function voiceToday(
  who: VoiceWho,
  nowMs = Date.now(),
): Promise<{ usedS: number; limitS: number }> {
  const dayStart = new Date(new Date(nowMs).toISOString().slice(0, 10));
  const limitS = VOICE.minutesPerDay[who.who] * 60;
  const [row] = await db()
    .select({ used: sql<number>`coalesce(sum(${schema.voiceCalls.seconds}), 0)::int` })
    .from(schema.voiceCalls)
    .where(and(mineWhere(who), gte(schema.voiceCalls.startedAt, dayStart)));
  return { usedS: row?.used ?? 0, limitS };
}

/** This person's calls: their account on this network, or their address when they haven't proven one. */
export function mineWhere(who: VoiceWho) {
  return who.account
    ? and(eq(schema.voiceCalls.net, who.net), eq(schema.voiceCalls.account, who.account.accountId))
    : and(isNull(schema.voiceCalls.account), eq(schema.voiceCalls.ipHash, who.ipHash));
}

/**
 * Calls left open by a process that's gone (a restart, a deploy) are closed at their last checkpoint, so they stop
 * looking live. `live` is the ids this process still holds.
 */
export async function closeOrphans(live: readonly string[]): Promise<void> {
  await db()
    .update(schema.voiceCalls)
    .set({
      endedAt: sql`${schema.voiceCalls.startedAt} + make_interval(secs => ${schema.voiceCalls.seconds})`,
      endReason: "lost",
    })
    .where(
      and(
        isNull(schema.voiceCalls.endedAt),
        live.length
          ? sql`${schema.voiceCalls.id} not in (${sql.join(
              live.map((id) => sql`${id}`),
              sql`, `,
            )})`
          : sql`true`,
      ),
    );
}
