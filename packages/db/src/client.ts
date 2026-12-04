import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const POOL_SIZE = 10;

/** One pool per process; the web app and the worker each create theirs from DATABASE_URL. */
export function createDb(connectionString: string) {
  const pool = new Pool({ connectionString, max: POOL_SIZE });
  // An idle connection the server closes (a database restart, a network drop) is reported here.
  // The pool has already discarded it and opens a fresh one on the next query; unhandled, the
  // event would crash the process.
  pool.on("error", (error) => {
    console.error("[db] idle connection lost:", error.message);
  });
  return { db: drizzle(pool, { schema }), pool };
}

export type Db = ReturnType<typeof createDb>["db"];
export type DbPool = ReturnType<typeof createDb>["pool"];
