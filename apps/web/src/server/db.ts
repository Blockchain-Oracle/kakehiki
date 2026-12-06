import { createDb, type Db } from "@kakehiki/db";

/**
 * The web app's one database pool, made on first use and kept across hot reloads in development. Reads and drafts
 * only: the web app never holds a signing key (PLAN §2).
 */
const holder = globalThis as unknown as { kakehikiDb?: Db };

export function db(): Db {
  if (holder.kakehikiDb) return holder.kakehikiDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  holder.kakehikiDb = createDb(url).db;
  return holder.kakehikiDb;
}
