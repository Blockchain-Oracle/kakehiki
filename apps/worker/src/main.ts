/**
 * The keeper process: on each network, the Supra feed (stored for charts and kept for proofs), the contract
 * indexer, and, where the House account is configured, the House keeper and its void-sweep schedules; plus the
 * market status (oracle age, Chainlink band, vault, breakers) and Coinbase candles. The archiver runs apart
 * (src/archiver.ts) with its own key and its own feed.
 */
import {
  BORROW,
  BORROW_RULES,
  HOUSE_RULES,
  LEDGER_POST_EVERY_MS,
  NETWORKS,
  NEWS_POLL_MS,
  ORDER_MANAGER,
} from "@kakehiki/core";
import { createDb, savePrices } from "@kakehiki/db";
import { runMigrations } from "@kakehiki/db/migrate";
import { EvmSigner } from "@kakehiki/hedera";
import { Reconciler } from "./activity/reconciler";
import { Away } from "./agents/away";
import { DecisionLog } from "./agents/decisions";
import { HouseAgents } from "./agents/house-agents";
import { HouseGuardian } from "./agents/house-guardian";
import { Journal } from "./agents/journal";
import { hasMasterKey } from "./agents/keys";
import { MarketView } from "./agents/market-view";
import { NewsDesk } from "./agents/news-desk";
import { PolicyWatch } from "./agents/policy-watch";
import { Provisioner } from "./agents/provision";
import { Pusher } from "./agents/push";
import { AgentRunner } from "./agents/runner";
import { TestReads } from "./agents/test-read";
import { ThinkingPayer } from "./agents/thinking";
import { startIndexer } from "./chain/indexer";
import { Funder } from "./funder/funder";
import { createHealthState, startHealthServer } from "./health";
import { HouseAgent, houseAgentId } from "./house/agent";
import { LedgerPoster } from "./house/ledger-post";
import { Liquidator } from "./house/liquidator";
import { HOUSE_POLICY, Keeper } from "./keeper/keeper";
import { OrderKeeper } from "./keeper/orders";
import { SweepScheduler } from "./keeper/sweeps";
import { every } from "./loop";
import { checkRole, marketOf, roleFromEnv } from "./market";
import { startCandles } from "./market/candles";
import { MarketStatus } from "./market/status";
import { startPriceFeed } from "./prices/feed";
import { ProofStore } from "./prices/proof-store";
import { proofToRows } from "./prices/rows";
import { TreasuryWatch } from "./treasury/watch";

const KEEPER_EVERY_MS = 1_000;
const HOUSE_EVERY_MS = HOUSE_RULES.everyS * 1000;
const POOL_EVERY_MS = HOUSE_RULES.pool.everyS * 1000;
const SWEEPS_EVERY_MS = 30_000;
const STATUS_EVERY_MS = 5_000;
const FUNDER_EVERY_MS = 1_000;
const RECONCILE_EVERY_MS = 15_000;
const AGENTS_EVERY_MS = 5_000;
/** The stepper waits on a test read: picked up within this. */
const TEST_READ_EVERY_MS = 1_500;
const PROVISION_EVERY_MS = 3_000;
/** Each agent pays its finished days of thinking to the House (R55); looked at every ten minutes. */
const THINKING_EVERY_MS = 600_000;
const POLICY_EVERY_MS = 10_000;
/** Owners' cancel asks are carried out, and waiting treasury proposals read back, this often. */
const TREASURY_EVERY_MS = 10_000;
/** How often the away job looks for events to push (asks also go the moment they are raised). */
const AWAY_EVERY_MS = 15_000;
const APP_URL = process.env.KAKEHIKI_APP_URL ?? "https://kakehiki.84.46.247.92.sslip.io";
/** Each finished day of the House's books is posted to its topic on the first pass after it settles. */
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

// Headlines for every agent, once a minute (the keyless RSS set).
const news = new NewsDesk(db);
stops.push(every(NEWS_POLL_MS, () => news.tick()));
health.sections.news = () => ({ lastReadMs: news.lastReadMs, failed: news.failed });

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
  // Money actions a page left open (a closed tab, a lagging mirror): settled on boot, then every 15 s.
  const reconciler = new Reconciler(db, network);
  await reconciler.tick().catch(() => {});
  stops.push(every(RECONCILE_EVERY_MS, () => reconciler.tick()));
  health.sections[`reconciler:${network}`] = () => reconciler.health;

  // The test funder (D6): testnet only, with its own key; without one, test accounts read `test-funds-out`.
  const funderRole = network === "testnet" ? roleFromEnv("FUNDER", network) : null;
  if (funderRole) {
    const funder = new Funder(db, network, funderRole);
    stops.push(every(FUNDER_EVERY_MS, () => funder.tick()));
    closers.push(() => funder.close());
    health.sections[`funder:${network}`] = () => funder.health;
    console.log(`[worker:${network}] test funder ${funderRole.accountId}`);
  }

  if (!market) {
    console.log(`[worker:${network}] no deployment: prices and status only`);
    continue;
  }

  // Agents (S03): published by the provisioner from the agents role (our operator pays each new account), live once
  // their owner's policy is on chain, run by the runner from their own sealed keys.
  // Pushes for what happens while people are away (A1): every kind, whether or not this worker runs agents.
  const pusher = new Pusher(db);
  const away = new Away(db, network, pusher);
  stops.push(every(AWAY_EVERY_MS, () => away.tick()));
  const agentsRole = roleFromEnv("AGENTS", network);
  if (agentsRole && hasMasterKey()) {
    const provisioner = new Provisioner(db, network, agentsRole, APP_URL);
    stops.push(every(PROVISION_EVERY_MS, () => provisioner.tick()));
    const watch = new PolicyWatch(db, network, market);
    stops.push(every(POLICY_EVERY_MS, () => watch.tick()));
    const houseAgents = new HouseAgents(db, network, market, agentsRole);
    stops.push(every(POLICY_EVERY_MS, () => houseAgents.tick()));
    const view = new MarketView(db, network, market);
    const runner = new AgentRunner(db, network, market, view, (ask) => {
      void away.ask(ask.askId).catch((error: unknown) => console.error(`[push:${network}]`, error));
    });
    stops.push(every(AGENTS_EVERY_MS, () => runner.tick()));
    const thinking = new ThinkingPayer(db, network, view);
    stops.push(every(THINKING_EVERY_MS, () => thinking.tick()));
    const testReads = new TestReads(db, network, view);
    stops.push(every(TEST_READ_EVERY_MS, () => testReads.tick()));
    closers.push(() => runner.close());
    health.sections[`agents:${network}`] = () => ({
      ...runner.health,
      provisioner: provisioner.lastError,
      policy: watch.lastError,
      houseAgents: houseAgents.lastError,
      push: pusher.lastError,
      away: { sent: away.sent, error: away.lastError },
      thinking: thinking.lastError,
      testReads: testReads.lastError,
    });
    console.log(`[worker:${network}] agents from ${agentsRole.accountId}`);
    // Treasuries: the app's cancel key deletes what a signed-in owner asked it to; waiting proposals settle.
    const treasuryWatch = new TreasuryWatch(db, network, agentsRole);
    stops.push(every(TREASURY_EVERY_MS, () => treasuryWatch.tick()));
    health.sections[`treasury:${network}`] = () => ({ lastError: treasuryWatch.lastError });
  } else {
    console.warn(
      `[worker:${network}] KAKEHIKI_AGENTS_${network.toUpperCase()}_* or the master key not set: no agents`,
    );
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

  // The House's Liquidation guardian on its own Morpho loan: the House signs its guard with the keeper's signer.
  if (agentsRole && hasMasterKey()) {
    const houseGuardian = new HouseGuardian(db, network, role, signer);
    stops.push(every(POLICY_EVERY_MS, () => houseGuardian.tick()));
    health.sections[`house-guardian:${network}`] = () => ({ lastError: houseGuardian.lastError });
  }

  const sweeps = new SweepScheduler(db, market, role);
  stops.push(every(SWEEPS_EVERY_MS, () => sweeps.tick()));
  closers.push(() => sweeps.close());
  health.sections[`sweeps:${network}`] = () => ({ lastError: sweeps.lastError });

  // Fills the order vault's limit orders once the pool reaches them and refunds expired ones. The vault can also sweep
  // itself on a Hedera schedule once `fundSweep` arms it; no deployment arms it yet, so this keeper is the only filler.
  const orders = new OrderKeeper(network, signer);
  stops.push(every(ORDER_MANAGER.keeperEveryS * 1000, () => orders.tick()));
  health.sections[`orders:${network}`] = () => orders.health;

  // The House as an agent (A9): its choices go to its own HCS topic before it acts; without a topic it doesn't act.
  if (!role.topicId) {
    console.warn(
      `[worker:${network}] KAKEHIKI_HOUSE_${network.toUpperCase()}_TOPIC not set: the House keeps, but doesn't price`,
    );
    continue;
  }
  const journal = new Journal(db, role, role.topicId);
  closers.push(() => journal.close());
  await journal
    .flush()
    .catch((error: unknown) =>
      console.error(
        `[house:${network}] records still queued:`,
        error instanceof Error ? error.message : error,
      ),
    );
  const agentId = await houseAgentId(db, role, signer.address);
  // One log for everything the House decides, so its records stay numbered in order on its topic.
  const houseLog = new DecisionLog(db, journal, agentId, role.accountId, network);
  const agent = new HouseAgent(db, market, role, signer, store, houseLog);
  stops.push(every(HOUSE_EVERY_MS, () => agent.tick()));

  // The House lends the borrow market's USDC and liquidates any position under 1.00, as a third account may, each
  // decided on its topic first.
  if (BORROW[network]) {
    const liquidator = new Liquidator(network, signer, houseLog);
    stops.push(every(BORROW_RULES.checkEveryS * 1000, () => liquidator.tick()));
    health.sections[`liquidator:${network}`] = () => liquidator.health;
  }
  // Our testnet pool has nobody else to keep it at the oracle (A10); mainnet uses SaucerSwap's own.
  if (network === "testnet") stops.push(every(POOL_EVERY_MS, () => agent.poolTick()));
  const ledger = new LedgerPoster(db, network, role.accountId, journal);
  stops.push(every(LEDGER_POST_EVERY_MS, () => ledger.tick()));
  health.sections[`house:${network}`] = () => ({
    ...agent.health,
    topic: role.topicId,
    ledger: { lastPosted: ledger.lastPosted, lastError: ledger.lastError },
  });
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
