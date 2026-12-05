import { type Network, TEST_ACCOUNT } from "@kakehiki/core";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db } from "../client";
import { funderStatus, testAccounts, testTopUps } from "../schema";

export type TestAccountRow = typeof testAccounts.$inferSelect;
export type TestTopUpRow = typeof testTopUps.$inferSelect;
export type FunderStatusRow = typeof funderStatus.$inferSelect;

/** A claim older than this is taken again (the funder stopped mid-step); its stored transaction ID says what landed. */
const RECLAIM_AFTER = sql`interval '2 minutes'`;
const DAY = sql`interval '24 hours'`;

export async function testAccountByKey(
  db: Db,
  net: Network,
  publicKey: string,
): Promise<TestAccountRow | null> {
  const [row] = await db
    .select()
    .from(testAccounts)
    .where(and(eq(testAccounts.net, net), eq(testAccounts.publicKey, publicKey)));
  return row ?? null;
}

export async function testAccountByAccountId(
  db: Db,
  net: Network,
  accountId: string,
): Promise<TestAccountRow | null> {
  const [row] = await db
    .select()
    .from(testAccounts)
    .where(and(eq(testAccounts.net, net), eq(testAccounts.accountId, accountId)));
  return row ?? null;
}

/** A test account this browser already asked for, under any key (one per browser). */
export async function testAccountByBrowser(
  db: Db,
  net: Network,
  browserId: string,
): Promise<TestAccountRow | null> {
  const [row] = await db
    .select()
    .from(testAccounts)
    .where(and(eq(testAccounts.net, net), eq(testAccounts.browserId, browserId)))
    .orderBy(desc(testAccounts.createdAt))
    .limit(1);
  return row ?? null;
}

/** Test accounts asked for from one IP address in the last day, without a judge code. */
export async function testAccountsFromIp(db: Db, ipHash: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(testAccounts)
    .where(
      and(
        eq(testAccounts.ipHash, ipHash),
        sql`${testAccounts.judgeCode} is null`,
        gte(testAccounts.createdAt, sql`now() - ${DAY}`),
      ),
    );
  return row?.n ?? 0;
}

/** Writes the request, or returns the one already there for this key (a reopened tab resumes it). */
export async function requestTestAccount(
  db: Db,
  input: {
    net: Network;
    publicKey: string;
    evmAddress: string;
    browserId: string;
    ipHash: string;
    judgeCode: string | null;
  },
): Promise<TestAccountRow> {
  await db.insert(testAccounts).values(input).onConflictDoNothing();
  const row = await testAccountByKey(db, input.net, input.publicKey);
  if (!row) throw new Error("test account request was not stored");
  return row;
}

/** The page says its key associated USDC; the funder sends the USDC grant next. */
export async function markTestAccountAssociated(
  db: Db,
  net: Network,
  publicKey: string,
  associateTxId: string | null,
): Promise<TestAccountRow | null> {
  const [row] = await db
    .update(testAccounts)
    .set({ state: "associated", associateTxId, claimedAt: null })
    .where(
      and(
        eq(testAccounts.net, net),
        eq(testAccounts.publicKey, publicKey),
        eq(testAccounts.state, "created"),
      ),
    )
    .returning();
  return row ?? (await testAccountByKey(db, net, publicKey));
}

/**
 * The next request the funder can work on: a new one to create, or an associated one to fund; one at a time, and a
 * claim that stalled is taken again after two minutes.
 */
export async function claimTestAccount(db: Db, net: Network): Promise<TestAccountRow | null> {
  const rows = await db.execute<{ id: string }>(sql`
    update ${testAccounts} set claimed_at = now()
    where id = (
      select id from ${testAccounts}
      where net = ${net} and state in ('requested', 'associated')
        and (claimed_at is null or claimed_at < now() - ${RECLAIM_AFTER})
      order by created_at limit 1 for update skip locked
    )
    returning id`);
  const id = rows.rows[0]?.id;
  if (!id) return null;
  const [row] = await db.select().from(testAccounts).where(eq(testAccounts.id, id));
  return row ?? null;
}

export async function updateTestAccount(
  db: Db,
  id: string,
  patch: Partial<Omit<TestAccountRow, "id" | "net" | "publicKey" | "createdAt" | "updatedAt">>,
): Promise<void> {
  await db.update(testAccounts).set(patch).where(eq(testAccounts.id, id));
}

/** The last top-up of a test account that sent or is on its way (one a day). */
export async function lastTopUp(db: Db, net: Network, accountId: string): Promise<TestTopUpRow | null> {
  const [row] = await db
    .select()
    .from(testTopUps)
    .where(
      and(
        eq(testTopUps.net, net),
        eq(testTopUps.accountId, accountId),
        inArray(testTopUps.state, ["requested", "sent"]),
      ),
    )
    .orderBy(desc(testTopUps.createdAt))
    .limit(1);
  return row ?? null;
}

export async function topUpById(db: Db, id: string): Promise<TestTopUpRow | null> {
  const [row] = await db.select().from(testTopUps).where(eq(testTopUps.id, id));
  return row ?? null;
}

/** Top-ups asked from this address in the last day, oldest first: a wallet's top-ups are capped per address. */
export async function topUpsFromIp(db: Db, net: Network, ipHash: string): Promise<Date[]> {
  const rows = await db
    .select({ createdAt: testTopUps.createdAt })
    .from(testTopUps)
    .where(
      and(
        eq(testTopUps.net, net),
        eq(testTopUps.ipHash, ipHash),
        sql`${testTopUps.createdAt} > now() - interval '1 day'`,
      ),
    )
    .orderBy(testTopUps.createdAt);
  return rows.map((r) => r.createdAt);
}

/** When this account can next get test funds, or null if it can now. */
export function nextTopUpAt(last: TestTopUpRow | null): Date | null {
  if (!last) return null;
  const next = new Date(last.createdAt.getTime() + TEST_ACCOUNT.topUp.everyH * 3_600_000);
  return next.getTime() > Date.now() ? next : null;
}

export async function requestTopUp(
  db: Db,
  net: Network,
  accountId: string,
  ipHash: string | null = null,
): Promise<TestTopUpRow> {
  const [row] = await db.insert(testTopUps).values({ net, accountId, ipHash }).returning();
  if (!row) throw new Error("top-up request was not stored");
  return row;
}

export async function claimTopUp(db: Db, net: Network): Promise<TestTopUpRow | null> {
  const rows = await db.execute<{ id: string }>(sql`
    update ${testTopUps} set claimed_at = now()
    where id = (
      select id from ${testTopUps}
      where net = ${net} and state = 'requested'
        and (claimed_at is null or claimed_at < now() - ${RECLAIM_AFTER})
      order by created_at limit 1 for update skip locked
    )
    returning id`);
  const id = rows.rows[0]?.id;
  return id ? topUpById(db, id) : null;
}

export async function updateTopUp(
  db: Db,
  id: string,
  patch: Partial<Omit<TestTopUpRow, "id" | "net" | "accountId" | "createdAt" | "updatedAt">>,
): Promise<void> {
  await db.update(testTopUps).set(patch).where(eq(testTopUps.id, id));
}

export async function saveFunderStatus(
  db: Db,
  status: { net: Network; accountId: string; tinybars: bigint; usdc: bigint; grantsLeft: number },
): Promise<void> {
  await db
    .insert(funderStatus)
    .values(status)
    .onConflictDoUpdate({
      target: funderStatus.net,
      set: {
        accountId: status.accountId,
        tinybars: status.tinybars,
        usdc: status.usdc,
        grantsLeft: status.grantsLeft,
      },
    });
}

export async function readFunderStatus(db: Db, net: Network): Promise<FunderStatusRow | null> {
  const [row] = await db.select().from(funderStatus).where(eq(funderStatus.net, net));
  return row ?? null;
}
