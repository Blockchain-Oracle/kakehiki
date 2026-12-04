import { createServer } from "node:http";
import { NETWORKS, type Network } from "@kakehiki/core";
import type { DbPool } from "@kakehiki/db";

const DEFAULT_PORT = 8080;
const DB_TIMEOUT_MS = 2_000;

/** What the worker has done lately, kept in memory and served at /health. */
export interface HealthState {
  startedAtMs: number;
  /** The newest oracle second stored per network. */
  lastObservedMs: Partial<Record<Network, number>>;
  lastError: Partial<Record<Network, { atMs: number; message: string }>>;
  /** Each part of the process (keeper, indexer, archive…) reports its own state here. */
  sections: Record<string, () => unknown>;
}

export function createHealthState(): HealthState {
  return { startedAtMs: Date.now(), lastObservedMs: {}, lastError: {}, sections: {} };
}

async function pingDb(pool: DbPool): Promise<boolean> {
  const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), DB_TIMEOUT_MS));
  const query = pool.query("select 1").then(
    () => true,
    () => false,
  );
  return Promise.race([query, timeout]);
}

/**
 * Liveness for Coolify, and the worker's status for the Status page. The probe fails only when the
 * database can't be reached, since a restart can help with that. A stale oracle is reported in the
 * body but never fails the probe: restarting the worker doesn't fix a third party's feed.
 */
export function startHealthServer(state: HealthState, pool: DbPool): () => Promise<void> {
  const port = Number(process.env.HEALTH_PORT ?? DEFAULT_PORT);
  const server = createServer(async (req, res) => {
    if (req.url !== "/health") {
      res.writeHead(404).end();
      return;
    }
    const now = Date.now();
    const dbOk = await pingDb(pool);
    const prices = Object.fromEntries(
      NETWORKS.map((network) => {
        const last = state.lastObservedMs[network];
        return [
          network,
          {
            lastObservedMs: last ?? null,
            ageMs: last === undefined ? null : now - last,
            lastError: state.lastError[network] ?? null,
          },
        ];
      }),
    );
    res.writeHead(dbOk ? 200 : 503, { "content-type": "application/json" });
    res.end(
      JSON.stringify(
        {
          ok: dbOk,
          db: dbOk ? "ok" : "unreachable",
          uptimeS: Math.round((now - state.startedAtMs) / 1000),
          prices,
          ...Object.fromEntries(Object.entries(state.sections).map(([name, report]) => [name, report()])),
        },
        (_key, value) => (typeof value === "bigint" ? value.toString() : value),
      ),
    );
  });
  server.listen(port);
  console.log(`[worker] health on :${port}/health`);
  return () => new Promise((resolve) => server.close(() => resolve()));
}
