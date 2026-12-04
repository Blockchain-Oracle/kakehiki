import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const POOL_SIZE = 10;

/** One pool per process; the web app and the worker each create theirs from DATABASE_URL. */
export function createDb(connectionString: string) {
  const pool = new Pool({ connectionString, max: POOL_SIZE });
  return { db: drizzle(pool, { schema }), pool };
}

export type Db = ReturnType<typeof createDb>["db"];
export type DbPool = ReturnType<typeof createDb>["pool"];
