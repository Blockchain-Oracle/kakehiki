/**
 * The archiver process (D39): a separate process with its own Hedera key and its own Supra feed. Per network it
 * keeps each pair's first observation in every boundary's window, with the full signed proof, in Postgres and on
 * its HCS topic, and backs up the House keeper: it records a needed boundary price, fills a live request or
 * expires one only when the House hasn't, a few seconds later (ARCHIVER_POLICY). It never pays rounds; the
 * scheduled void sweep covers those if the House is down.
 */
import { NETWORKS } from "@kakehiki/core";
import { createDb } from "@kakehiki/db";
import { runMigrations } from "@kakehiki/db/migrate";
import { EvmSigner } from "@kakehiki/hedera";
import { Archive } from "./archiver/archive";
import { createHealthState, startHealthServer } from "./health";
import { ARCHIVER_POLICY, Keeper } from "./keeper/keeper";
import { every } from "./loop";
import { checkRole, marketOf, roleFromEnv } from "./market";
import { startPriceFeed } from "./prices/feed";
import { ProofStore } from "./prices/proof-store";

const ARCHIVE_EVERY_MS = 1_000;
const BACKUP_EVERY_MS = 2_000;
const TINYBARS_PER_HBAR = 100_000_000;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");
const { db, pool } = createDb(databaseUrl);
await runMigrations(db, pool);

const health = createHealthState();
const stopHealth = startHealthServer(health, pool);
const stops: (() => void)[] = [];
const closers: (() => void)[] = [];

for (const network of NETWORKS) {
  const role = roleFromEnv("ARCHIVER", network);
  if (!role) {
    console.warn(`[archiver:${network}] KAKEHIKI_ARCHIVER_${network.toUpperCase()}_* not set: not archiving`);
    continue;
  }
  const signer = new EvmSigner(network, role.privateKey);
  const tinybars = await checkRole("Archiver", role, signer.address);
  console.log(
    `[archiver:${network}] ${role.accountId} (${signer.address}) · ${(tinybars / TINYBARS_PER_HBAR).toFixed(2)} HBAR · ` +
      `topic ${role.topicId ?? "none"}`,
  );

  const store = new ProofStore();
  stops.push(startPriceFeed(network, store, health));
  const market = marketOf(network);

  const archive = new Archive(db, network, market, role, store);
  stops.push(every(ARCHIVE_EVERY_MS, () => archive.tick()));
  closers.push(() => archive.close());
  health.sections[`archive:${network}`] = () => ({
    ...archive.health,
    account: role.accountId,
    topic: role.topicId,
  });

  if (!market) continue;
  const backup = new Keeper(db, market, role, signer, store, ARCHIVER_POLICY);
  stops.push(every(BACKUP_EVERY_MS, () => backup.tick()));
  health.sections[`backup:${network}`] = () => ({ ...backup.health, backlog: signer.backlog });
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
console.log("[archiver] started");
