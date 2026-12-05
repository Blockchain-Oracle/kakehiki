/**
 * Runs the Activity reconciler alone against DATABASE_URL, for a few minutes: the same `Reconciler` the worker runs,
 * without the House, keeper or archiver (no keys). For checking locally what a closed tab's row settles to.
 * Usage: pnpm exec tsx src/spike/reconcile-once.ts <minutes>
 */
import { createDb } from "@kakehiki/db";
import { Reconciler } from "../activity/reconciler";

const minutes = Number(process.argv[2] ?? "1");
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const { db, pool } = createDb(url);
const reconciler = new Reconciler(db, "testnet");
const until = Date.now() + minutes * 60_000;
while (Date.now() < until) {
  await reconciler.tick();
  console.log(new Date().toISOString().slice(11, 19), JSON.stringify(reconciler.health));
  await new Promise((resolve) => setTimeout(resolve, 15_000));
}
await pool.end();
