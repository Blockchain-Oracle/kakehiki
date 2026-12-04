import { NETWORKS } from "@kakehiki/core";
import { createDb, runMigrations, savePrices } from "@kakehiki/db";
import { startPricePoller } from "./prices/poller";
import { proofToRows } from "./prices/rows";

const LOG_EVERY_MS = 10_000;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");
const { db, pool } = createDb(databaseUrl);
await runMigrations(db);
console.log("[worker] database migrated");

const lastLogged = new Map<string, number>();
const savedSinceLog = new Map<string, number>();

const stops = NETWORKS.map((network) =>
  startPricePoller(network, {
    async onProof(proof) {
      const rows = proofToRows(network, proof);
      const saved = await savePrices(db, rows);
      savedSinceLog.set(network, (savedSinceLog.get(network) ?? 0) + saved);

      const now = Date.now();
      if (now - (lastLogged.get(network) ?? 0) < LOG_EVERY_MS) return;
      lastLogged.set(network, now);
      const line = rows
        .map(
          (row) =>
            `${row.asset} ${Number(row.price) / 10 ** row.decimals} (${proof.receivedAtMs - row.observedMs} ms old)`,
        )
        .join(" · ");
      console.log(`[prices:${network}] ${line} · ${savedSinceLog.get(network)} rows saved`);
      savedSinceLog.set(network, 0);
    },
    onError(network, error) {
      console.error(`[prices:${network}]`, error instanceof Error ? error.message : error);
    },
  }),
);

const shutdown = async () => {
  for (const stop of stops) stop();
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
console.log("[worker] started");
