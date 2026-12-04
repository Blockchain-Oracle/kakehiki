/**
 * The keeper process: on each network, the Supra feed (stored for charts and kept for proofs), the contract
 * indexer, and, where the House account is configured, the House keeper and its void-sweep schedules; plus the
 * market status (oracle age, Chainlink band, vault, breakers) and Coinbase candles. The archiver runs apart
 * (src/archiver.ts) with its own key and its own feed.
 */
import { NETWORKS } from "@kakehiki/core";
import { createDb, runMigrations, savePrices } from "@kakehiki/db";
import { EvmSigner } from "@kakehiki/hedera";
import { startIndexer } from "./chain/indexer";
import { createHealthState, startHealthServer } from "./health";
import { HOUSE_POLICY, Keeper } from "./keeper/keeper";
import { SweepScheduler } from "./keeper/sweeps";
import { every } from "./loop";
import { checkRole, marketOf, roleFromEnv } from "./market";
import { startCandles } from "./market/candles";
import { MarketStatus } from "./market/status";
import { startPriceFeed } from "./prices/feed";
import { ProofStore } from "./prices/proof-store";
import { proofToRows } from "./prices/rows";

const KEEPER_EVERY_MS = 1_000;
const SWEEPS_EVERY_MS = 30_000;
const STATUS_EVERY_MS = 5_000;
const TINYBARS_PER_HBAR = 100_000_000;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");
const { db, pool } = createDb(databaseUrl);
await runMigrations(db, pool);
console.log("[worker] database migrated");

const health = createHealthState();
const stopHealth = startHealthServer(health, pool);
const stops: (() => void)[] = [startCandles(db)];
const closers: (() => void)[] = [];

for (const network of NETWORKS) {
  const store = new ProofStore();
  stops.push(startPriceFeed(network, store, health, (proof) => savePrices(db, proofToRows(network, proof))));

  const market = marketOf(network);
  const status = new MarketStatus(db, network, market, store);
  stops.push(every(STATUS_EVERY_MS, () => status.tick()));
  health.sections[`status:${network}`] = () => ({
    version: market?.version ?? null,
    lastError: status.lastError,
  });
  if (!market) {
    console.log(`[worker:${network}] no deployment: prices and status only`);
    continue;
  }

  const role = roleFromEnv("HOUSE", network);
  let keeper: Keeper | null = null;
  const indexer = startIndexer(db, market, () => void keeper?.tick());
  stops.push(indexer.stop);
  health.sections[`indexer:${network}`] = () => indexer.health;

  if (!role) {
    console.warn(
      `[worker:${network}] KAKEHIKI_HOUSE_${network.toUpperCase()}_* not set: indexing only, no keeper`,
    );
    continue;
  }
  const signer = new EvmSigner(network, role.privateKey);
  const tinybars = await checkRole("House", role, signer.address);
  console.log(
    `[worker:${network}] House ${role.accountId} (${signer.address}) · ${(tinybars / TINYBARS_PER_HBAR).toFixed(2)} HBAR · ` +
      `market ${market.version}`,
  );
  const house = new Keeper(db, market, role, signer, store, HOUSE_POLICY);
  keeper = house;
  stops.push(every(KEEPER_EVERY_MS, () => house.tick()));
  health.sections[`keeper:${network}`] = () => ({
    ...house.health,
    account: role.accountId,
    backlog: signer.backlog,
  });

  const sweeps = new SweepScheduler(db, market, role);
  stops.push(every(SWEEPS_EVERY_MS, () => sweeps.tick()));
  closers.push(() => sweeps.close());
  health.sections[`sweeps:${network}`] = () => ({ lastError: sweeps.lastError });
}

const shutdown = async () => {
  for (const stop of stops) stop();
  for (const close of closers) close();
  await stopHealth();
  await pool.end();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
console.log("[worker] started");
