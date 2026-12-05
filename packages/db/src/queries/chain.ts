import type { Network } from "@kakehiki/core";
import { sql } from "drizzle-orm";
import type { Db } from "../client";

/** Wakes the web app's event stream after the indexer writes contract events (prices have their own channel). */
export const CHAIN_CHANNEL = "chain";

/** What a page needs to know to refresh: which network, which events, and the rounds and accounts they touched. */
export interface ChainNotice {
  net: Network;
  events: string[];
  rounds: string[];
  accounts: string[];
}

/** Postgres caps a notification at 8,000 bytes: past this many ids a page refreshes everything anyway. */
const MAX_IDS = 40;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Sends the notice inside the indexer's transaction, so listeners hear it only once the events are committed (and
 * never for a page that rolled back).
 */
export async function notifyChain(tx: Tx | Db, notice: ChainNotice): Promise<void> {
  const payload: ChainNotice = {
    net: notice.net,
    events: [...new Set(notice.events)],
    rounds: [...new Set(notice.rounds)].slice(0, MAX_IDS),
    accounts: [...new Set(notice.accounts)].slice(0, MAX_IDS),
  };
  await tx.execute(sql`select pg_notify(${CHAIN_CHANNEL}, ${JSON.stringify(payload)})`);
}
