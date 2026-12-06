/**
 * S01 acceptance #7 (not filled, partly filled), #8 (sell-back) and #15 (R1: the trader's real network fee), with
 * the keeper running as it does for everyone:
 * - a live request whose limit the price passes is refused by the fill itself, its stake back in that transaction;
 * - a live request for 2% of the vault on a side priced under 50¢ would pay more than the 4% position cap, so the
 *   fill buys exactly the cap and returns the rest of the stake in the same transaction;
 * - that position, on a side the caps now close to new entries, is sold back at fair minus the spread anyway, and
 *   the vault stays solvent;
 * - R1 (D52): every `enter` and live request this run sent costs what the review quotes: ≈ $0.02, ≈ $0.04 for the
 *   entry that opens a round.
 *
 *   set -a; . ~/.secrets/kakehiki/roles-testnet.env; set +a
 *   cd apps/worker && pnpm exec tsx src/acceptance/edges-run.ts
 */
import { ASSETS, MARKET, roundBookAbi } from "@kakehiki/core";
import { networkUsdPerHbar } from "@kakehiki/hedera";
import type { Hex } from "viem";
import { Desk, dollars, type Held, S, share, sleep, utc } from "./desk";
import { Ledger, scopeOf, writeRun } from "./report";

const NETWORK = "testnet" as const;
const FIVE = 300;
/** A side this cheap stays under 50¢ through the fill, where 2% of the vault buys more than the 4% cap. */
const CHEAP = 0.47;
const ROUNDS_TO_TRY = 3;
/** Six next-lane entries take about 46 s (the keeper-off run, 5 Dec) and the lane closes 10 s before the start. */
const NEXT_LEAD_S = 120;
/** The trader's network fee the review quotes (D52), at its rounding: joining a round with positions, opening one. */
const QUOTED_FEE_USD = { join: 0.025, open: 0.045 } as const;

const desk = Desk.fromEnv(NETWORK);
const limits = await desk.limits();
const stake = limits.minStake;
const startedMs = Date.now();
const usdcBefore = await desk.usdcBalance();
const vaultBefore = await desk.vaultBooks();
const checks: string[] = [];
const check = (ok: boolean, what: string) => {
  checks.push(`- ${ok ? "PASS" : "FAIL"}: ${what}`);
  console.log(`${utc(Date.now())} ${ok ? "PASS" : "FAIL"}: ${what}`);
};
const book = desk.contracts.RoundBook.address as Hex;
console.log(
  `trader ${desk.accountId} on ${desk.version}: ${dollars(usdcBefore)} USDC; vault NAV ${dollars(vaultBefore.nav)}`,
);
if (usdcBefore < 8n * stake + limits.perTrade) throw new Error(`Not enough USDC: ${dollars(usdcBefore)}`);
await desk.allowVault(8n * stake + limits.perTrade);

const held: Held[] = [];
const requests: bigint[] = [];
const boundaries: number[] = [];
let notFilledDone = false;
let partial: Held | null = null;

for (let attempt = 1; attempt <= ROUNDS_TO_TRY && !partial; attempt++) {
  // Both sides of all three 5-minute rounds at the next boundary, so the keeper records its prices.
  const nowS = Math.floor(Date.now() / S);
  let B = Math.ceil(nowS / FIVE) * FIVE;
  if (B - nowS < NEXT_LEAD_S + 15) B += FIVE;
  boundaries.push(B, B + FIVE);
  console.log(`round ${attempt}: boundary ${utc(B * S)}`);
  await sleep((B - NEXT_LEAD_S) * S - Date.now());
  for (const asset of ASSETS)
    for (const up of [true, false]) held.push(await desk.enterNext(asset, FIVE, B, up, stake));
  await desk.untilFinal(ASSETS, B, (B + 120) * S);

  // 1. Not filled: a limit far under the quote; the keeper's fill refuses it and returns the stake.
  if (!notFilledDone) {
    // The dearer side at the lowest limit a 0.3 stake may ask (stake / position cap, about 26¢): only a fall of
    // 25¢ or more in the 1–3 s before the fill would meet it. A limit 4¢ under was met once, when BTC Down fell
    // 10¢ in 3 s (run of 5 Dec 03:15, request #22).
    const [upQ, downQ] = await Promise.all([true, false].map((up) => desk.liveQuote("BTC", FIVE, B, up)));
    const up = (upQ?.price ?? 0) >= (downQ?.price ?? 0);
    const q = (up ? upQ : downQ) as { price: number };
    const limit = share((stake * 10n ** 18n) / limits.perPosition) + 0.001;
    const id = await desk.requestLive("BTC", FIVE, B, up, stake, limit);
    requests.push(id);
    const status = await desk.untilSettled(id, (MARKET.requestTtlS + 30) * S);
    // The refund is read from the fill's own transaction: other rounds pay the wallet at the same time.
    const ended = status === "not_filled" ? await desk.endedBy(id, "NotFilled") : null;
    check(
      status === "not_filled" && ended?.paid === stake,
      `request #${id} with a limit of ${limit.toFixed(4)} against a quote of ${q.price.toFixed(4)} ended ${status}; ` +
        `its fill (${ended?.hash ?? "none"}) paid back ${dollars(ended?.paid ?? 0n)} of the ${dollars(stake)} stake`,
    );
    notFilledDone = true;
  }

  // 2. Partly filled: wait for a side under 50¢, then ask for 2% of the vault with a loose limit.
  // Room after the fill for the sell-back, which the live lane's close also bounds.
  const closeAt = (B + FIVE - MARKET.liveLaneCloseBeforeEndS - 50) * S;
  while (!partial && Date.now() < closeAt) {
    const quotes = await Promise.all(
      ASSETS.flatMap((asset) =>
        [true, false].map(async (up) => ({ asset, up, ...(await desk.liveQuote(asset, FIVE, B, up)) })),
      ),
    );
    const cheapest = quotes.sort((x, y) => x.price - y.price)[0];
    if (cheapest && cheapest.price <= CHEAP) {
      const { asset, up } = cheapest;
      console.log(`${utc(Date.now())} ${asset} ${up ? "Up" : "Down"} quotes ${cheapest.price.toFixed(4)}`);
      // The caps move with NAV as other rounds settle: read them now, and judge the fill by what the request
      // itself reserved when it landed (D34, D37), not by caps read at the start.
      const now = await desk.limits();
      const r = await desk.enterLive(asset, FIVE, B, up, now.perTrade, MARKET.ceilingPrice - cheapest.price);
      requests.push(r.requestId);
      if (r.held) {
        const fill = await desk.fillOf(r.requestId);
        const { maxPayout } = await desk.request(r.requestId);
        held.push(r.held);
        const whole = (now.perTrade * 10n ** 18n) / fill.price;
        // One partial fill is the check; whatever it shows, the run goes on to sell this position back.
        partial = r.held;
        check(
          whole > maxPayout &&
            fill.payout === maxPayout &&
            fill.refund > 0n &&
            fill.cost + fill.refund === now.perTrade,
          `request #${r.requestId} for ${dollars(now.perTrade)} filled at ${share(fill.price).toFixed(4)}, where the whole stake would pay ${dollars(whole)}: ` +
            `pays ${dollars(fill.payout)}, the ${dollars(maxPayout)} it reserved (${maxPayout === now.perPosition ? "the position cap" : `the position cap is ${dollars(now.perPosition)}`}), ` +
            `costs ${dollars(fill.cost)} and returns ${dollars(fill.refund)} in the same transaction`,
        );
      } else {
        check(false, `request #${r.requestId} for the partial fill ended ${r.status}`);
        break;
      }
    } else {
      await sleep(8 * S);
    }
  }
}
if (!partial) throw new Error(`No side under ${CHEAP} in ${ROUNDS_TO_TRY} rounds`);

// 3. Sell back the capped position. A new entry on its side is refused by the caps; the sell-back is not.
// The new entry is the one the app would send: the most a trade may stake, at the quote plus 2¢ (D53). A request
// reserves stake ÷ its limit, so a looser limit reserves less and can slip under a side that is in fact full.
const a = ASSETS.indexOf(partial.asset);
const probeQuote = await desk.liveQuote(partial.asset, FIVE, partial.startTs, partial.up);
const probeLimit = Math.min(probeQuote.price + MARKET.heldPriceSlack, MARKET.ceilingPrice);
const probeStake = (await desk.limits()).perTrade;
const blocked = await desk.simulate({
  address: book,
  abi: roundBookAbi,
  functionName: "requestEnter",
  args: [
    a,
    BigInt(FIVE),
    BigInt(partial.startTs),
    partial.up,
    probeStake,
    BigInt(Math.round(probeLimit * 1e6)) * 10n ** 12n,
  ],
});
// The sale asks for its quote less 2¢ a share at worst (D53). A far-from-even side can move more than that in the
// seconds before the fill: then the position stays, nothing is paid, and the run asks again while the lane is open.
const sellsCloseAt = (partial.startTs + FIVE - MARKET.liveLaneCloseBeforeEndS - 5) * S;
let sale = await desk.sellBack(partial);
while (sale.status === "not_filled" && Date.now() < sellsCloseAt) {
  const ended = await desk.endedBy(sale.sellId, "NotFilled", true);
  const still = await desk.position(partial.positionId);
  check(
    still.status === "open" && ended.paid === 0n,
    `sell-back #${sale.sellId} asked ≥ ${dollars(sale.minProceeds)} (quote ${sale.quoted.proceeds.toFixed(4)} at ${sale.quoted.price.toFixed(4)}); the price moved further, so its fill (${ended.hash}) left position #${partial.positionId} ${still.status} and paid ${dollars(ended.paid)}`,
  );
  sale = await desk.sellBack(partial);
}
const salePaid = sale.hash ? await desk.paidIn(sale.hash) : 0n;
const vaultAfterSale = await desk.vaultBooks();
check(
  blocked !== null &&
    sale.status === "filled" &&
    salePaid === sale.proceeds &&
    sale.proceeds >= sale.minProceeds,
  `a new ${partial.asset} ${partial.up ? "Up" : "Down"} entry of ${dollars(probeStake)} at ≤ ${probeLimit.toFixed(4)} is refused (${blocked}); position #${partial.positionId} sold back anyway (sell-back #${sale.sellId}, ${sale.status}) for ${dollars(sale.proceeds)}, at least the ${dollars(sale.minProceeds)} asked from a quote of ${sale.quoted.proceeds.toFixed(4)} (${sale.quoted.price.toFixed(4)} a share) (${sale.hash})`,
);
check(
  vaultAfterSale.solvent,
  `vault solvent after the sale: cash ${dollars(vaultAfterSale.cash)} ≥ reserved ${dollars(vaultAfterSale.reserved)} + owed ${dollars(vaultAfterSale.owed)} + escrowed ${dollars(vaultAfterSale.escrowed)}; it holds ${dollars(vaultAfterSale.held)} USDC`,
);

// 4. Every round settles and pays.
const last = Math.max(...held.map((h) => h.startTs)) + FIVE;
const outcomes = await desk.untilResolved(held, (last + 300) * S);
const vaultAfter = await desk.vaultBooks();
check(
  vaultAfter.solvent,
  `vault solvent once every round paid; NAV ${dollars(vaultBefore.nav)} → ${dollars(vaultAfter.nav)}`,
);

// 5. R1 (D52): the fees the review quotes are what the network charged. The network prices fees in dollars and
// charges them in HBAR at its own exchange rate, so that rate (not HBAR's market price) turns them back into dollars.
const usdPerHbar = await networkUsdPerHbar(NETWORK);
const openers = new Set<Hex>();
const seen = new Set<string>();
for (const h of held) {
  const round = `${h.asset}:${h.startTs}`;
  if (h.lane === "next" && !seen.has(round)) openers.add(h.entryHash);
  seen.add(round);
}
const enters = desk.sent.filter((t) => t.action.startsWith("enter "));
const fees = (list: typeof enters) => list.map((t) => t.feeHbar * usdPerHbar);
const range = (usd: number[]) => `$${Math.min(...usd).toFixed(4)}–$${Math.max(...usd).toFixed(4)}`;
const opening = fees(enters.filter((t) => openers.has(t.hash)));
const joining = fees(enters.filter((t) => !openers.has(t.hash)));
const requesting = fees(desk.sent.filter((t) => t.action.startsWith("request ")));
check(
  opening.length > 0 &&
    joining.length > 0 &&
    Math.max(...joining) <= QUOTED_FEE_USD.join &&
    Math.max(...opening) <= QUOTED_FEE_USD.open &&
    Math.max(...requesting) <= QUOTED_FEE_USD.join,
  `R1 (D52) at the network's $${usdPerHbar.toFixed(6)} an HBAR: ${joining.length} entries into a round with positions ${range(joining)} ` +
    `(review says ≈ $0.02), ${opening.length} that opened a round ${range(opening)} (≈ $0.04), ${requesting.length} live requests ${range(requesting)}; ` +
    `against the ${dollars(stake)} minimum that is ${((100 * Math.max(...joining)) / dollars(stake)).toFixed(1)}% at most when joining`,
);

const usdcAfter = await desk.usdcBalance();
const ledger = new Ledger(desk);
const rounds = new Set<number>();
for (const h of held) rounds.add((await desk.position(h.positionId)).round);
const scope = scopeOf(held, rounds, boundaries);
for (const id of requests) scope.requests.add(id);
const events = await ledger.events(startedMs - 5 * S, Date.now(), scope);
const first = boundaries[0] ?? 0;
writeRun("S01-7-8-15-edges", first, [
  `# S01 acceptance #7, #8, #15: not filled, partly filled, sold back, and R1, from ${utc(first * S)} UTC, ${new Date(first * S).toISOString().slice(0, 10)}`,
  "",
  `Market ${desk.version} on ${NETWORK}. Trader \`${desk.accountId}\`. USDC ${dollars(usdcBefore)} → ${dollars(usdcAfter)}. Caps: ${dollars(limits.perTrade)} a trade, ${dollars(limits.perPosition)} a position.`,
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
]);
