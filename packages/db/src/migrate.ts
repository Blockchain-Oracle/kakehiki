import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Db, DbPool } from "./client";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("../migrations", import.meta.url));
/** Any fixed number: every process that migrates this database takes the same lock. */
const MIGRATION_LOCK = 4_242_001;

/**
 * Applies pending migrations; each process that writes (the keeper and the archiver) runs this at boot so a deploy
 * brings its own schema. Drizzle's migrator takes no lock, so two processes starting together would both apply
 * the same migration: a session advisory lock makes the second wait, then find nothing left to do.
 */
export async function runMigrations(db: Db, pool: DbPool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);
    try {
      await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    } finally {
      await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK]);
    }
  } finally {
    client.release();
  }
}
