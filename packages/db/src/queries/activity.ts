import type { Network } from "@kakehiki/core";
import { and, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "../client";
import { activity } from "../schema";

export type ActivityRow = typeof activity.$inferSelect;
export type ActivityState = ActivityRow["state"];

/** An action not yet settled: it holds its object's lock (`activity_open_object_idx`). */
export const OPEN_STATES = ["sending", "accepted", "unknown"] as const satisfies readonly ActivityState[];

export async function activityByClientRef(db: Db, clientRef: string): Promise<ActivityRow | null> {
  const [row] = await db.select().from(activity).where(eq(activity.clientRef, clientRef));
  return row ?? null;
}

/** The action this browser still has open on this object, if any. */
export async function openActivityFor(
  db: Db,
  net: Network,
  account: string,
  objectRef: string,
  browser: string,
): Promise<ActivityRow | null> {
  const [row] = await db
    .select()
    .from(activity)
    .where(
      and(
        eq(activity.net, net),
        eq(activity.account, account),
        eq(activity.objectRef, objectRef),
        eq(activity.browser, browser),
        inArray(activity.state, OPEN_STATES),
      ),
    );
  return row ?? null;
}

/**
 * Writes an action down as `sending` before the wallet is asked. A repeat of the same client reference returns the
 * row already there; another action still open on the same object wins, and comes back as the conflict.
 */
export async function startActivity(
  db: Db,
  input: typeof activity.$inferInsert & { objectRef: string; browser: string },
): Promise<{ row: ActivityRow; conflict: boolean }> {
  const [inserted] = await db
    .insert(activity)
    .values({ ...input, state: "sending" })
    .onConflictDoNothing()
    .returning();
  if (inserted) return { row: inserted, conflict: false };
  const same = await activityByClientRef(db, input.clientRef);
  if (same) return { row: same, conflict: false };
  const open = await openActivityFor(db, input.net, input.account, input.objectRef, input.browser);
  if (!open) throw new Error("activity was neither written nor held by another action");
  return { row: open, conflict: true };
}

/** Changes an action that is still open; a settled one is left as it is and returned. */
export async function updateOpenActivity(
  db: Db,
  clientRef: string,
  patch: Partial<Pick<ActivityRow, "state" | "txId" | "failure" | "detail">>,
): Promise<ActivityRow | null> {
  const [row] = await db
    .update(activity)
    .set(patch)
    .where(and(eq(activity.clientRef, clientRef), inArray(activity.state, OPEN_STATES)))
    .returning();
  return row ?? (await activityByClientRef(db, clientRef));
}

/** Open actions on a network not touched for `quietSeconds`: the reconciler's work. */
export async function staleOpenActivity(db: Db, net: Network, quietSeconds: number): Promise<ActivityRow[]> {
  return db
    .select()
    .from(activity)
    .where(
      and(
        eq(activity.net, net),
        inArray(activity.state, OPEN_STATES),
        lt(activity.updatedAt, sql`now() - make_interval(secs => ${quietSeconds})`),
      ),
    )
    .orderBy(activity.createdAt)
    .limit(50);
}

/** Who may see a row: the worker's rows anyone, a browser's rows that browser only (null: a visitor sees the worker's). */
function visibleTo(browser: string | null) {
  return browser ? or(isNull(activity.browser), eq(activity.browser, browser)) : isNull(activity.browser);
}

export interface ActivityPage {
  limit: number;
  /** Rows written before this time (the previous page's last `createdAt`). */
  before?: Date;
  /** Only these actions (the page's type filter). */
  actions?: readonly string[];
  /** Only what this agent did (the page's agent filter). */
  agentId?: string;
}

/** An account's actions, newest first, a page at a time. */
export async function recentActivity(
  db: Db,
  net: Network,
  account: string,
  browser: string | null,
  page: ActivityPage,
): Promise<ActivityRow[]> {
  return db
    .select()
    .from(activity)
    .where(
      and(
        eq(activity.net, net),
        eq(activity.account, account),
        visibleTo(browser),
        page.before ? lt(activity.createdAt, page.before) : undefined,
        page.actions?.length ? inArray(activity.action, [...page.actions]) : undefined,
        page.agentId ? eq(activity.agentId, page.agentId) : undefined,
      ),
    )
    .orderBy(desc(activity.createdAt))
    .limit(page.limit);
}

/**
 * Which of `txIds` this browser already sees as its own Activity rows (lowercase): the chain's copy of the same
 * transaction is left out, whatever page either lands on.
 */
export async function knownActivityTxIds(
  db: Db,
  net: Network,
  account: string,
  browser: string | null,
  txIds: readonly string[],
): Promise<Set<string>> {
  if (txIds.length === 0) return new Set();
  const rows = await db
    .select({ txId: activity.txId })
    .from(activity)
    .where(
      and(
        eq(activity.net, net),
        eq(activity.account, account),
        visibleTo(browser),
        inArray(
          sql`lower(${activity.txId})`,
          txIds.map((t) => t.toLowerCase()),
        ),
      ),
    );
  return new Set(rows.flatMap((r) => (r.txId ? [r.txId.toLowerCase()] : [])));
}

/** How many of an account's actions are still open, for the wallet button's "1 pending". */
export async function pendingActivityCount(
  db: Db,
  net: Network,
  account: string,
  browser: string | null,
): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(activity)
    .where(
      and(
        eq(activity.net, net),
        eq(activity.account, account),
        visibleTo(browser),
        inArray(activity.state, [...OPEN_STATES]),
      ),
    );
  return row?.count ?? 0;
}
