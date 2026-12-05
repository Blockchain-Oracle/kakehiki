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
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { ASSETS, type Asset, NETWORK_CONFIG, roundBookAbi, SUPRA_PAIRS, usd } from "@kakehiki/core";
import { publicClient } from "@kakehiki/hedera";
import type { Hex } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import { Desk, dollars, type Held, type MarketLog, S, share, sleep, utc } from "./desk";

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

const { values } = parseArgs({ options: { stake: { type: "string" } } });
const desk = Desk.fromEnv(NETWORK);
const limits = await desk.limits();
const stake = values.stake ? usd(Number(values.stake)) : limits.minStake;
const startedMs = Date.now();
const usdcBefore = await desk.usdcBalance();
const hbarBefore = await desk.hbarBalance();
const need = 18n * stake;

console.log(
  `trader ${desk.accountId} (${desk.address}) on ${desk.version}: ${dollars(usdcBefore)} USDC, ${hbarBefore.toFixed(2)} HBAR`,
);
console.log(
  `caps: ${dollars(limits.perTrade)} a trade, ${dollars(limits.perPosition)} a position, ${dollars(limits.perSide)} a side, ` +
    `${dollars(limits.openRiskCap)} open; stake ${dollars(stake)}`,
);
if (usdcBefore < need)
  throw new Error(`The run needs ${dollars(need)} USDC in flight; the trader has ${dollars(usdcBefore)}`);
if (hbarBefore < 8) throw new Error(`The trader needs about 8 HBAR for gas; it has ${hbarBefore.toFixed(2)}`);
await desk.allowVault(usd(50));

// The coincident boundary: the next quarter hour with room to send the next-lane entries first.
const nowS = Math.floor(Date.now() / S);
let B = Math.ceil(nowS / FIFTEEN) * FIFTEEN;
if (B - nowS < 75) B += FIFTEEN;
console.log(
  `boundary ${utc(B * S)} UTC: 5- and 15-minute rounds start together; entries from ${utc((B - NEXT_LEAD_S) * S)}`,
);
await sleep((B - NEXT_LEAD_S) * S - Date.now());

const held: Held[] = [];
const say = (h: Held, extra = "") =>
  console.log(
    `${utc(Date.now())} ${h.lane.padEnd(4)} ${h.asset} ${h.cadence / 60}m ${h.up ? "Up  " : "Down"} position #${h.positionId}: ` +
      `${dollars(h.stake)} at ${share(h.price).toFixed(4)} pays ${dollars(h.payout)} · ${h.entryHash}${extra}`,
  );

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
const book = desk.contracts.RoundBook.address as Hex;
const gate = desk.contracts.PriceGate.address as Hex;
const [bookLogs, gateLogs] = await Promise.all([
  desk.logs(book, startedMs - 5 * S, Date.now()),
  desk.logs(gate, (B - 5) * S, Date.now()),
]);
const house = (
  (await publicClient(NETWORK).readContract({
    address: book,
    abi: roundBookAbi,
    functionName: "house",
  })) as Hex
).toLowerCase();
const archiverKey = process.env.KAKEHIKI_ARCHIVER_TESTNET_KEY;
const archiver = archiverKey ? privateKeyToAddress(archiverKey as Hex).toLowerCase() : null;
const names = new Map<string, string>([
  [desk.address.toLowerCase(), "trader"],
  [house, "House"],
]);
if (archiver) names.set(archiver, "archiver");
const senders = new Map<Hex, string>();
async function who(hash: Hex): Promise<string> {
  const known = senders.get(hash);
  if (known) return known;
  const from = await desk.senderOf(hash);
  const name = from ? (names.get(from) ?? from) : "?";
  senders.set(hash, name);
  return name;
}

const positionIds = new Set(held.map((h) => h.positionId));
const requestIds = new Set(held.flatMap((h) => (h.requestId ? [h.requestId] : [])));
const roundIdx = new Set<number>();
for (const h of held) roundIdx.add((await desk.position(h.positionId)).round);
const boundaries = new Set([B, B + FIVE, B + FIFTEEN]);
const pairs = new Set<number>(Object.values(SUPRA_PAIRS));

type Args = Record<string, unknown>;
const mine = (log: MarketLog): boolean => {
  const a = (log.event.args ?? {}) as Args;
  if (typeof a.position === "bigint" && positionIds.has(a.position)) return true;
  if (typeof a.request === "bigint" && requestIds.has(a.request)) return true;
  if (typeof a.round === "number" && roundIdx.has(a.round)) return true;
  if (typeof a.boundaryTs === "bigint" && typeof a.pair === "number")
    return boundaries.has(Number(a.boundaryTs)) && pairs.has(a.pair);
  return false;
};
const ledger = [...bookLogs, ...gateLogs].filter(mine).sort((x, y) => x.timestamp.localeCompare(y.timestamp));

const hashscan = (hash: Hex) =>
  `[${hash.slice(0, 10)}…](${NETWORK_CONFIG[NETWORK].hashscanUrl}/transaction/${hash})`;
const describe = (log: MarketLog): string => {
  const a = (log.event.args ?? {}) as Args;
  switch (log.event.eventName) {
    case "Entered":
      return `position #${a.position} in round ${a.round}: ${a.up ? "Up" : "Down"} ${dollars(a.stake as bigint)} at ${share(a.price as bigint).toFixed(4)}, pays ${dollars(a.payout as bigint)}`;
    case "EntryRequested":
      return `request #${a.request} in round ${a.round}: ${a.up ? "Up" : "Down"} ${dollars(a.stake as bigint)} ≤ ${share(a.maxPrice as bigint).toFixed(4)}, reserves ${dollars(a.reserved as bigint)}`;
    case "EntryFilled":
      return `request #${a.request} → position #${a.position} at ${share(a.price as bigint).toFixed(4)} (observed ${utc(Number(a.observedMs))}.${String(Number(a.observedMs) % 1000).padStart(3, "0")}), pays ${dollars(a.payout as bigint)}, refund ${dollars(a.refund as bigint)}`;
    case "NotFilled":
      return `request #${a.request} not filled (reason ${a.reason}) at ${share(a.price as bigint).toFixed(4)}`;
    case "RequestExpired":
      return `request #${a.request} expired, refunded`;
    case "RoundOpened":
      return `round ${a.round} opened: ${ASSETS[Number(a.asset)]} ${Number(a.cadence) / 60}m from ${utc(Number(a.startTs) * S)}`;
    case "RoundSettled":
      return `round ${a.round} settled ${a.upWon ? "Up" : "Down"}: ${a.startPrice} → ${a.endPrice}, winners ${dollars(a.winnersPaid as bigint)}, House ${dollars(a.houseResult as bigint)}`;
    case "RoundVoided":
      return `round ${a.round} voided, refunds ${dollars(a.refunds as bigint)}`;
    case "PositionPaid":
      return `position #${a.position} paid ${dollars(a.amount as bigint)}${a.refund ? " (refund)" : ""}, HTS code ${a.code}`;
    case "PriceRecorded":
      return `${Object.entries(SUPRA_PAIRS).find(([, p]) => p === a.pair)?.[0]} at ${utc(Number(a.boundaryTs) * S)}: ${a.price} (×10^-${a.decimals}), observed +${Number(a.observedMs) - Number(a.boundaryTs) * S} ms${a.replaced ? ", replacing a later one" : ""}`;
    default:
      return log.event.eventName ?? "?";
  }
};

const lines: string[] = [];
lines.push(
  `# S01 acceptance #4: all six series around ${utc(B * S)} UTC, ${new Date(B * S).toISOString().slice(0, 10)}`,
);
lines.push("");
lines.push(
  `Market ${desk.version} on ${NETWORK} (RoundBook \`${book}\`). Trader \`${desk.accountId}\` (\`${desk.address}\`), stake ${dollars(stake)} USDC.`,
);
lines.push(
  `USDC ${dollars(usdcBefore)} → ${dollars(usdcAfter)} (${dollars(usdcAfter - usdcBefore)}); HBAR ${hbarBefore.toFixed(2)} → ${hbarAfter.toFixed(2)}.`,
);
if (anomalies.length > 0) lines.push("", "Asked again:", ...anomalies.map((a) => `- ${a}`));
lines.push(
  "",
  "## Positions",
  "",
  "| # | Series | Lane | Side | Stake | Price | Pays | Result | Entry |",
  "|---|---|---|---|---|---|---|---|---|",
);
for (const h of held) {
  lines.push(
    `| ${h.positionId} | ${h.asset} ${h.cadence / 60}m | ${h.lane} | ${h.up ? "Up" : "Down"} | ${dollars(h.stake)} | ${share(h.price).toFixed(4)} | ${dollars(h.payout)} | ${outcomes.get(h.positionId)} | ${hashscan(h.entryHash)} |`,
  );
}
lines.push(
  "",
  "## Every transaction, in consensus order",
  "",
  "| Time (UTC) | Sender | Event | Tx |",
  "|---|---|---|---|",
);
for (const log of ledger) {
  const time = new Date(Number(log.timestamp.split(".")[0]) * S).toISOString().slice(11, 19);
  lines.push(
    `| ${time}.${log.timestamp.split(".")[1]?.slice(0, 3)} | ${await who(log.hash)} | ${describe(log)} | ${hashscan(log.hash)} |`,
  );
}
lines.push(
  "",
  "## The trader's own transactions",
  "",
  "| Action | Gas used | Fee (HBAR) | Tx |",
  "|---|---|---|---|",
);
for (const t of desk.sent)
  lines.push(`| ${t.action} | ${t.gasUsed} | ${t.feeHbar.toFixed(4)} | ${hashscan(t.hash)} |`);

// One price per pair at B opens both the 5- and the 15-minute round.
const atB = ledger.filter(
  (l) => l.event.eventName === "PriceRecorded" && Number((l.event.args as Args).boundaryTs) === B,
);
lines.push("", "## One proof, both rounds", "");
for (const asset of ASSETS) {
  const recorded = atB.filter((l) => (l.event.args as Args).pair === SUPRA_PAIRS[asset]);
  const opened = await Promise.all([FIVE, FIFTEEN].map((c) => desk.roundIndex(asset, c, B)));
  const starts = opened.map((idx) => {
    const settled = ledger.find(
      (l) => l.event.eventName === "RoundSettled" && (l.event.args as Args).round === idx,
    );
    return settled ? String((settled.event.args as Args).startPrice) : "not settled";
  });
  lines.push(
    `- ${asset}: ${recorded.length} price recorded at ${utc(B * S)} (${recorded.map((l) => hashscan(l.hash)).join(", ")}); ` +
      `the 5-minute round ${opened[0]} and the 15-minute round ${opened[1]} settled from opening prices ${starts.join(" and ")}` +
      `${starts[0] === starts[1] ? ", the same" : ", DIFFERENT"}.`,
  );
}

const dir = new URL("../../../../context/acceptance/runs/", import.meta.url);
mkdirSync(dir, { recursive: true });
const file = new URL(
  `S01-4-series-${new Date(B * S).toISOString().slice(0, 16).replace(/[:T]/g, "")}.md`,
  dir,
);
writeFileSync(file, `${lines.join("\n")}\n`);
console.log(`\n${lines.join("\n")}\n\nwritten to ${file.pathname}`);
