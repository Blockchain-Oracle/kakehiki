/**
 * S01 acceptance #5, #6 and #7's expiry: the market with nobody running it. The worker (keeper, indexer, sweep
 * scheduler, House agent) and the archiver stop for one boundary B, through Coolify. Then a trader alone:
 * - records BTC's opening and closing price itself, fills its own live request, and collects its win;
 * - leaves a live request unfilled and expires it after 20 s: the stake comes back in full;
 * - voids ETH's round by collecting its positions once the opening price can no longer be recorded (B + 10 min);
 * and HBAR's round, left alone, is voided by the hour's scheduled sweep that the worker created before it stopped
 * (D40), which Hedera runs with the worker still down. Every stake comes back in full. Then both apps start again.
 *
 * B is the next HH:40: its 5-minute rounds' void deadline (B + 15 min) falls inside the hour, so the hour's sweep
 * runs at HH+1:00:30, about 21 minutes after B.
 *
 *   ssh -o ExitOnForwardFailure=yes -f -N -L 8001:127.0.0.1:8000 "$COOLIFY_SSH_HOST"   # the Coolify API
 *   set -a; . ~/.secrets/kakehiki/roles-testnet.env; set +a
 *   (COOLIFY_SSH_HOST is the deploy server's SSH host; COOLIFY_CONTEXT the Coolify CLI context)
 *   cd apps/worker && pnpm exec tsx src/acceptance/alone-run.ts
 */
import { execFileSync } from "node:child_process";
import { type Asset, type EntityId, entityIdToEvmAddress, MARKET } from "@kakehiki/core";
import { mirrorGet } from "@kakehiki/hedera";
import { z } from "zod";
import { Desk, dollars, type Held, S, share, sleep, utc } from "./desk";
import { Ledger, scopeOf, writeRun } from "./report";

const NETWORK = "testnet" as const;
const FIVE = 300;
const HOUR = 3600;
/** Coolify's applications: the worker (keeper, indexer, sweeps, House) and the archiver. */
const APPS = { worker: "axftvi4s5zi9cp7i9ii0utne", archiver: "lyja5nudalust9koefi67xpk" } as const;
const ENTER_AT_S = 200;
const STOP_AT_S = 100;

const desk = Desk.fromEnv(NETWORK);
const houseAccount = process.env.KAKEHIKI_HOUSE_TESTNET_ACCOUNT;
if (!houseAccount) throw new Error("KAKEHIKI_HOUSE_TESTNET_ACCOUNT is not set");
const limits = await desk.limits();
const stake = limits.minStake;
const startedMs = Date.now();
const usdcBefore = await desk.usdcBalance();
const hbarBefore = await desk.hbarBalance();
const checks: string[] = [];
const check = (ok: boolean, what: string) => {
  checks.push(`- ${ok ? "PASS" : "FAIL"}: ${what}`);
  console.log(`${utc(Date.now())} ${ok ? "PASS" : "FAIL"}: ${what}`);
};

/** The Coolify API is reached through an SSH port-forward to the box; reopened if it has dropped. */
function openTunnel(): void {
  execFileSync(
    "ssh",
    [
      "-o",
      "ExitOnForwardFailure=yes",
      "-o",
      "ConnectTimeout=10",
      "-o",
      "ServerAliveInterval=30",
      "-f",
      "-N",
      "-L",
      "8001:127.0.0.1:8000",
      requireEnv("COOLIFY_SSH_HOST"),
    ],
    { stdio: "ignore" },
  );
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function coolify(...args: string[]): string {
  const run = () =>
    execFileSync("coolify", ["--context", requireEnv("COOLIFY_CONTEXT"), ...args, "--format", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  try {
    const out = run();
    JSON.parse(out);
    return out;
  } catch {
    // An empty or failed answer is a dropped tunnel: open it again and ask once more.
    try {
      openTunnel();
    } catch {
      // Already listening: the retry shows whether Coolify answers.
    }
    return run();
  }
}
const status = (app: string) => (JSON.parse(coolify("app", "get", app)) as { status: string }).status;
async function untilStatus(app: string, wanted: RegExp, timeoutMs: number): Promise<string> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const now = status(app);
    if (wanted.test(now) || Date.now() > until) return now;
    await sleep(3 * S);
  }
}

console.log(
  `trader ${desk.accountId} on ${desk.version}: ${dollars(usdcBefore)} USDC, ${hbarBefore.toFixed(2)} HBAR`,
);
for (const [name, app] of Object.entries(APPS)) {
  const now = status(app);
  if (!now.startsWith("running")) throw new Error(`${name} is ${now}; the run starts with both apps running`);
}
if (usdcBefore < 8n * stake)
  throw new Error(`The run needs ${dollars(8n * stake)} USDC; the trader has ${dollars(usdcBefore)}`);
await desk.allowVault(8n * stake);

// B: the next HH:40 with time to enter first.
const nowS = Math.floor(Date.now() / S);
let B = Math.floor(nowS / HOUR) * HOUR + 40 * 60;
while (B - nowS < ENTER_AT_S + 30) B += HOUR;
const bucket = Math.floor((B + FIVE + MARKET.voidAfterS) / HOUR);
const sweepAtS = (bucket + 1) * HOUR + 30;
console.log(
  `boundary ${utc(B * S)}; the hour-${bucket} sweep runs at ${utc(sweepAtS * S)}; entries at ${utc((B - ENTER_AT_S) * S)}`,
);
await sleep((B - ENTER_AT_S) * S - Date.now());

// 1. With everything running: both sides of BTC, ETH and HBAR's 5-minute rounds at B.
const held: Held[] = [];
for (const asset of ["BTC", "ETH", "HBAR"] as const) {
  for (const up of [true, false]) {
    const h = await desk.enterNext(asset, FIVE, B, up, stake);
    held.push(h);
    console.log(
      `${utc(Date.now())} next ${asset} ${up ? "Up" : "Down"} position #${h.positionId} · ${h.entryHash}`,
    );
  }
}
const ofAsset = (asset: Asset) => held.filter((h) => h.asset === asset);

// The hour's sweep must exist before the worker stops: it is what voids HBAR's round.
const schedulesSchema = z.object({
  schedules: z.array(
    z.object({
      schedule_id: z.string(),
      memo: z.string(),
      expiration_time: z.string().nullable(),
      executed_timestamp: z.string().nullable(),
    }),
  ),
});
async function sweepSchedule() {
  const page = await mirrorGet(
    NETWORK,
    `/schedules?account.id=${houseAccount}&order=desc&limit=50`,
    schedulesSchema,
  );
  return (
    page?.schedules.find((s) => s.memo.startsWith(`kakehiki ${desk.version} sweep hour ${bucket} #`)) ?? null
  );
}
let schedule = await sweepSchedule();
while (!schedule && Date.now() < (B - STOP_AT_S) * S) {
  await sleep(5 * S);
  schedule = await sweepSchedule();
}
if (!schedule)
  throw new Error(`No sweep scheduled for hour ${bucket} by ${utc(Date.now())}: not stopping anything`);
console.log(
  `${utc(Date.now())} sweep ${schedule.schedule_id} (${schedule.memo}) runs at ${schedule.expiration_time}`,
);

// 2. Stop both apps for the boundary.
await sleep((B - STOP_AT_S) * S - Date.now());
const outcomes = new Map<bigint, string>();
let expiredRequest: bigint | null = null;
try {
  for (const app of Object.values(APPS)) coolify("app", "stop", app);
  for (const [name, app] of Object.entries(APPS)) {
    const now = await untilStatus(app, /^exited|^stopped/, 90 * S);
    if (!/^exited|^stopped/.test(now)) throw new Error(`${name} is still ${now}`);
  }
  check(Date.now() < B * S, `worker and archiver stopped before ${utc(B * S)} (${utc(Date.now())})`);

  // 3. The trader records BTC's opening price itself; nobody records ETH's or HBAR's.
  const opened = await desk.recordPrice("BTC", B);
  console.log(
    `${utc(Date.now())} recorded BTC at ${utc(B * S)}, observed +${opened.observedMs - B * S} ms · ${opened.hash}`,
  );
  await sleep((B + 20) * S - Date.now());
  const [eth, hbar] = await Promise.all([desk.boundary("ETH", B), desk.boundary("HBAR", B)]);
  check(
    !eth.recorded && !hbar.recorded,
    "nobody else recorded a price at B: the keeper and archiver are down",
  );
  await desk.untilFinal(["BTC"], B, (B + 120) * S);

  // 4. A live request the trader fills itself.
  const q = await desk.liveQuote("BTC", FIVE, B, true);
  const filledId = await desk.requestLive(
    "BTC",
    FIVE,
    B,
    true,
    stake,
    Math.min(q.price + 0.02, MARKET.ceilingPrice),
  );
  const own = await desk.fillOwn(filledId, "BTC");
  check(own.filled !== null, `the trader filled its own request #${filledId} (${own.hash})`);
  if (own.filled) {
    const h: Held = {
      positionId: own.filled.position,
      asset: "BTC",
      cadence: FIVE,
      startTs: B,
      lane: "live",
      up: true,
      stake: own.filled.cost,
      payout: own.filled.payout,
      price: own.filled.price,
      entryHash: own.hash,
      requestId: filledId,
    };
    held.push(h);
    console.log(`${utc(Date.now())} live BTC Up position #${h.positionId} at ${share(h.price).toFixed(4)}`);
  }

  // 5. One nobody fills: anyone (here the trader) expires it after 20 s for the whole stake.
  const before = await desk.usdcBalance();
  const q2 = await desk.liveQuote("BTC", FIVE, B, false);
  expiredRequest = await desk.requestLive(
    "BTC",
    FIVE,
    B,
    false,
    stake,
    Math.min(q2.price + 0.02, MARKET.ceilingPrice),
  );
  const escrowed = await desk.usdcBalance();
  const expiry = await desk.expire(expiredRequest);
  // The refund is read from the expiry's own transaction, apart from anything else reaching the wallet.
  const back = await desk.paidIn(expiry);
  check(
    before - escrowed === stake && back === stake,
    `request #${expiredRequest} expired after ${MARKET.requestTtlS} s: ${dollars(stake)} escrowed, ${dollars(back)} back in the expiry (${expiry})`,
  );

  // 6. The closing price, then the trader collects: the round settles and pays the winner.
  const closed = await desk.recordPrice("BTC", B + FIVE);
  console.log(`${utc(Date.now())} recorded BTC at ${utc((B + FIVE) * S)} · ${closed.hash}`);
  await desk.untilFinal(["BTC"], B + FIVE, (B + FIVE + 120) * S);
  const btc = ofAsset("BTC");
  const collected = await desk.collect(
    btc.map((h) => h.positionId),
    "collect BTC",
  );
  const btcOut = await desk.untilResolved(btc, (B + FIVE + 120) * S);
  for (const [id, o] of btcOut) outcomes.set(id, o);
  const btcRound = await desk.roundIndex("BTC", FIVE, B);
  check(
    [...btcOut.values()].includes("won") && (await desk.round(btcRound)).status === "settled",
    `the trader's collect settled BTC's round ${btcRound} and paid its win (${collected})`,
  );

  // 7. ETH's opening price is lost at B + 10 min: collecting voids the round and refunds both sides.
  await sleep((B + MARKET.voidAfterS + 3) * S - Date.now());
  const eths = ofAsset("ETH");
  const voided = await desk.collect(
    eths.map((h) => h.positionId),
    "collect ETH (void)",
  );
  const ethOut = await desk.untilResolved(eths, Date.now() + 60 * S);
  for (const [id, o] of ethOut) outcomes.set(id, o);
  check(
    [...ethOut.values()].every((o) => o === "refunded"),
    `collecting ETH's positions voided its round and refunded every stake (${voided})`,
  );

  // 8. HBAR's round: the scheduled sweep voids it with the worker still down.
  const hbars = ofAsset("HBAR");
  await sleep(sweepAtS * S - Date.now());
  const hbarOut = await desk.untilResolved(hbars, (sweepAtS + 180) * S);
  for (const [id, o] of hbarOut) outcomes.set(id, o);
  const ran = await sweepSchedule();
  check(
    [...hbarOut.values()].every((o) => o === "refunded") && ran?.executed_timestamp != null,
    `schedule ${ran?.schedule_id} ran at ${ran?.executed_timestamp} with the worker down and voided HBAR's round, every stake refunded`,
  );
} finally {
  // Both apps start again whatever happened (a start is a deploy of the branch's head).
  for (const app of Object.values(APPS)) {
    try {
      coolify("app", "start", app);
    } catch (error) {
      console.error(`starting ${app} failed: ${error instanceof Error ? error.message : error}`);
    }
  }
  console.log(`${utc(Date.now())} worker and archiver starting again`);
}

for (const [name, app] of Object.entries(APPS)) {
  const now = await untilStatus(app, /^running/, 10 * 60 * S);
  check(now.startsWith("running"), `${name} is ${now} again`);
}

const usdcAfter = await desk.usdcBalance();
const ledger = new Ledger(desk);
ledger.name(entityIdToEvmAddress(houseAccount as EntityId), "House (scheduled)");
const rounds = new Set<number>();
for (const h of held) rounds.add((await desk.position(h.positionId)).round);
const scope = scopeOf(held, rounds, [B, B + FIVE]);
if (expiredRequest) scope.requests.add(expiredRequest);
const events = await ledger.events(startedMs - 5 * S, Date.now(), scope);
const lines = [
  `# S01 acceptance #5, #6, #7 (expiry): nobody running the market at ${utc(B * S)} UTC, ${new Date(B * S).toISOString().slice(0, 10)}`,
  "",
  `Market ${desk.version} on ${NETWORK}. Trader \`${desk.accountId}\`, stake ${dollars(stake)} USDC. Worker and archiver stopped through Coolify before ${utc(B * S)} and started again after the hour-${bucket} sweep.`,
  `USDC ${dollars(usdcBefore)} → ${dollars(usdcAfter)} (${dollars(usdcAfter - usdcBefore)}).`,
  "",
  "## Checks",
  "",
  ...checks,
  "",
  "## Positions",
  "",
  ...ledger.positionTable(held, outcomes),
  "",
  "## Every transaction, in consensus order",
  "",
  ...(await ledger.eventTable(events)),
  "",
  "## The trader's own transactions",
  "",
  ...ledger.sentTable(),
];
writeRun("S01-5-6-alone", B, lines);
