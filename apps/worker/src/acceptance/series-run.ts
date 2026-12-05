/**
 * S01 acceptance #4: one trader enters Up and Down on the next and the live lane of all six series, around a
 * boundary where a 5- and a 15-minute round start together (one recorded price per pair opens both), then waits
 * for every round to settle from Supra's proofs and pay its winners. Writes the transaction list for the stage
 * report to context/acceptance/runs/.
 *
 * Money, at the testnet caps (2% a trade, 4% a side, 10% open, of the vault's NAV): every round takes both sides,
 * so its net risk stays near zero, and live requests go one at a time (each reserves its largest payout until it
 * fills). At most 18 stakes are out at once: 12 on the next lane and 6 on the 5-minute live lane; the 15-minute
 * live lane waits for the 5-minute winners to be paid.
 *
 *   set -a; . ~/.secrets/kakehiki/roles-testnet.env; set +a
 *   cd apps/worker && pnpm exec tsx src/acceptance/series-run.ts [--stake 0.3]
 */
import { parseArgs } from "node:util";
import { ASSETS, type Asset, SUPRA_PAIRS, usd } from "@kakehiki/core";
import { Desk, dollars, type Held, S, share, sleep, utc } from "./desk";
import { type Args, Ledger, scopeOf, writeRun } from "./report";

const NETWORK = "testnet" as const;
const FIVE = 300;
const FIFTEEN = 900;
/** Time to send the twelve next-lane entries before the lane closes 10 s ahead of the boundary. */
const NEXT_LEAD_S = 150;
const NEXT_LAST_S = 12;
/** A live request needs this long before its lane closes, 60 s ahead of the end. */
const LIVE_LAST_S = 75;
/** Rounds pay from 31 s after their end; give the keeper this long. */
const PAY_GRACE_S = 300;

const { values } = parseArgs({ options: { stake: { type: "string" }, resume: { type: "string" } } });
const desk = Desk.fromEnv(NETWORK);
const limits = await desk.limits();
const stake = values.stake ? usd(Number(values.stake)) : limits.minStake;
/** `--resume <boundary seconds>`: the next-lane entries for that boundary are on chain; carry on from them. */
const resumeAt = values.resume ? Number(values.resume) : null;
const startedMs = resumeAt ? (resumeAt - NEXT_LEAD_S - 30) * S : Date.now();
let usdcBefore = await desk.usdcBalance();
const hbarBefore = await desk.hbarBalance();
const need = 18n * stake;

console.log(
  `trader ${desk.accountId} (${desk.address}) on ${desk.version}: ${dollars(usdcBefore)} USDC, ${hbarBefore.toFixed(2)} HBAR`,
);
console.log(
  `caps: ${dollars(limits.perTrade)} a trade, ${dollars(limits.perPosition)} a position, ${dollars(limits.perSide)} a side, ` +
    `${dollars(limits.openRiskCap)} open; stake ${dollars(stake)}`,
);
if (!resumeAt && usdcBefore < need)
  throw new Error(`The run needs ${dollars(need)} USDC in flight; the trader has ${dollars(usdcBefore)}`);
if (hbarBefore < 8) throw new Error(`The trader needs about 8 HBAR for gas; it has ${hbarBefore.toFixed(2)}`);
await desk.allowVault(usd(50));

const held: Held[] = [];
const say = (h: Held, extra = "") =>
  console.log(
    `${utc(Date.now())} ${h.lane.padEnd(4)} ${h.asset} ${h.cadence / 60}m ${h.up ? "Up  " : "Down"} position #${h.positionId}: ` +
      `${dollars(h.stake)} at ${share(h.price).toFixed(4)} pays ${dollars(h.payout)} · ${h.entryHash}${extra}`,
  );

// The coincident boundary: the next quarter hour with room to send the next-lane entries first.
const nowS = Math.floor(Date.now() / S);
let B = resumeAt ?? Math.ceil(nowS / FIFTEEN) * FIFTEEN;
if (resumeAt) {
  if (B % FIFTEEN !== 0) throw new Error(`--resume ${B} is not a quarter-hour boundary`);
  held.push(...(await desk.nextLaneSince(startedMs)).filter((h) => h.startTs === B));
  console.log(`resuming at ${utc(B * S)} UTC with ${held.length} next-lane positions already on chain`);
  for (const h of held) say(h);
  if (held.length !== 12) throw new Error(`Expected the 12 next-lane positions at ${utc(B * S)}`);
  // The balance before the run is the balance now plus the stakes already entered.
  usdcBefore += held.reduce((sum, h) => sum + h.stake, 0n);
} else {
  if (B - nowS < 75) B += FIFTEEN;
  console.log(
    `boundary ${utc(B * S)} UTC: 5- and 15-minute rounds start together; entries from ${utc((B - NEXT_LEAD_S) * S)}`,
  );
  await sleep((B - NEXT_LEAD_S) * S - Date.now());

  // 1. Next lane: both sides of all six series, every round starting at B.
  for (const asset of ASSETS) {
    for (const cadence of [FIVE, FIFTEEN]) {
      for (const up of [true, false]) {
        if (Date.now() > (B - NEXT_LAST_S) * S)
          throw new Error("The next lane closed before the twelve entries were in");
        const h = await desk.enterNext(asset, cadence, B, up, stake);
        held.push(h);
        say(h);
      }
    }
  }
}

// 2. Live lane on the 5-minute rounds, once B's opening prices are final.
await desk.untilFinal(ASSETS, B, (B + 150) * S);
console.log(`${utc(Date.now())} opening prices at ${utc(B * S)} are final: the live lane is open`);
const anomalies: string[] = [];

async function live(asset: Asset, cadence: number, up: boolean): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (Date.now() > (B + cadence - LIVE_LAST_S) * S)
      throw new Error(`The ${cadence / 60}m live lane closed`);
    const r = await desk.enterLive(asset, cadence, B, up, stake);
    if (r.held) {
      held.push(r.held);
      say(r.held, ` (request #${r.requestId}, quoted ${r.quoted.toFixed(4)})`);
      return;
    }
    anomalies.push(
      `request #${r.requestId} ${asset} ${cadence / 60}m ${up ? "Up" : "Down"}: ${r.status} (attempt ${attempt})`,
    );
    console.log(
      `${utc(Date.now())} request #${r.requestId} ${r.status}; ${attempt === 1 ? "asking again" : "giving up"}`,
    );
    if (r.status === "expired" || r.status === "pending")
      throw new Error("Nobody filled a live request in time");
  }
  throw new Error(`${asset} ${cadence / 60}m ${up ? "Up" : "Down"} live never filled`);
}

for (const asset of ASSETS) for (const up of [true, false]) await live(asset, FIVE, up);

// 3. The 5-minute rounds settle and pay; their winners fund the 15-minute live lane.
const fives = held.filter((h) => h.cadence === FIVE);
const fiveOutcomes = await desk.untilResolved(fives, (B + FIVE + PAY_GRACE_S) * S);
console.log(`${utc(Date.now())} 5-minute rounds resolved: ${[...fiveOutcomes.values()].join(", ")}`);

// 4. Live lane on the 15-minute rounds.
for (const asset of ASSETS) for (const up of [true, false]) await live(asset, FIFTEEN, up);

// 5. The 15-minute rounds settle and pay.
const fifteens = held.filter((h) => h.cadence === FIFTEEN);
const fifteenOutcomes = await desk.untilResolved(fifteens, (B + FIFTEEN + PAY_GRACE_S) * S);
console.log(`${utc(Date.now())} 15-minute rounds resolved: ${[...fifteenOutcomes.values()].join(", ")}`);
const outcomes = new Map([...fiveOutcomes, ...fifteenOutcomes]);

// 6. The ledger: every event around the run, from the mirror, with who sent each transaction.
await sleep(10 * S);
const usdcAfter = await desk.usdcBalance();
const hbarAfter = await desk.hbarBalance();
const roundIdx = new Set<number>();
for (const h of held) roundIdx.add((await desk.position(h.positionId)).round);
const ledger = new Ledger(desk);
const events = await ledger.events(
  startedMs - 5 * S,
  Date.now(),
  scopeOf(held, roundIdx, [B, B + FIVE, B + FIFTEEN]),
);

const lines: string[] = [
  `# S01 acceptance #4: all six series around ${utc(B * S)} UTC, ${new Date(B * S).toISOString().slice(0, 10)}`,
  "",
  `Market ${desk.version} on ${NETWORK} (RoundBook \`${desk.contracts.RoundBook.address}\`). Trader \`${desk.accountId}\` (\`${desk.address}\`), stake ${dollars(stake)} USDC.`,
  `USDC ${dollars(usdcBefore)} → ${dollars(usdcAfter)} (${dollars(usdcAfter - usdcBefore)}); HBAR ${hbarBefore.toFixed(2)} → ${hbarAfter.toFixed(2)}.`,
];
if (anomalies.length > 0) lines.push("", "Asked again:", ...anomalies.map((a) => `- ${a}`));
lines.push("", "## Positions", "", ...ledger.positionTable(held, outcomes));
lines.push("", "## Every transaction, in consensus order", "", ...(await ledger.eventTable(events)));
lines.push("", "## The trader's own transactions", "", ...ledger.sentTable());

// One price per pair at B opens both the 5- and the 15-minute round.
lines.push("", "## One proof, both rounds", "");
for (const asset of ASSETS) {
  const recorded = events.filter(
    (l) =>
      l.event.eventName === "PriceRecorded" &&
      Number((l.event.args as Args).boundaryTs) === B &&
      (l.event.args as Args).pair === SUPRA_PAIRS[asset],
  );
  const opened = await Promise.all([FIVE, FIFTEEN].map((c) => desk.roundIndex(asset, c, B)));
  const starts = opened.map((idx) => {
    const settled = events.find(
      (l) => l.event.eventName === "RoundSettled" && (l.event.args as Args).round === idx,
    );
    return settled ? String((settled.event.args as Args).startPrice) : "not settled";
  });
  lines.push(
    `- ${asset}: ${recorded.length} price recorded at ${utc(B * S)} (${recorded.map((l) => ledger.hashscan(l.hash)).join(", ")}); ` +
      `the 5-minute round ${opened[0]} and the 15-minute round ${opened[1]} settled from opening prices ${starts.join(" and ")}` +
      `${starts[0] === starts[1] ? ", the same" : ", DIFFERENT"}.`,
  );
}
writeRun("S01-4-series", B, lines);
