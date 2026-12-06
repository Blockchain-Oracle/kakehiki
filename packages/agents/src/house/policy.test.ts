/**
 * The House's rules (A9, A10, D38, D50): the money decisions it takes on its own, each at the edge where it turns.
 *   pnpm --filter @kakehiki/agents test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HOUSE_RULES, liveAnchorNav } from "@kakehiki/core";
import { tickToSqrtPriceX96, tradeStart, tradeToPrice } from "@kakehiki/hedera";
import { decide, type HouseView, lean, skewFor, spreadFor, tiltFor } from "./policy";
import { decidePool } from "./pool";

const WAD = 10n ** 18n;
const USDC = 1_000_000n;
const wad = (x: number) => (BigInt(Math.round(x * 1e6)) * WAD) / 1_000_000n;
const CADENCES = [300, 900];
const SIGMA = [18_731, 16_029, 19_033];
const HALF_STEP = [wad(0.00125), wad(0.0005), 5_000_000_000_000n];
const PRICE = [44_415.425, 1_398.6075, 0.04331];

/** A healthy House with every lever where the rules already put it: nothing to do. */
function view(over: Partial<HouseView> = {}): HouseView {
  return {
    nowMs: 1_800_000_000_000,
    nav: 28n * USDC,
    principal: 28n * USDC,
    anchorNav: 28n * USDC,
    houseHold: false,
    reserved: 0n,
    sigmaBps: SIGMA,
    spread: [wad(0.025), wad(0.025), wad(0.025)],
    measured: SIGMA.map((s) => ({ sigmaBps: s, samples: 360 })),
    deviationBps: [null, null, null],
    sigmaChangedAtMs: [null, null, null],
    skew: [wad(0.05), wad(0.05), wad(0.05)],
    flow: [0, 1, 2].map(() => ({ up: 0n, down: 0n, entries: 0 })),
    tilt: PRICE.map((usd, i) => CADENCES.map((c) => tiltFor(usd, HALF_STEP[i] ?? 0n, SIGMA[i] ?? 0, c).tilt)),
    halfStep: HALF_STEP,
    oracleUsd: PRICE,
    hbar: 148,
    usdc: 0n,
    usdPerHbar: 0.04331,
    refillFails: false,
    ...over,
  };
}

const kinds = (v: HouseView) => decide(v).map((i) => (i.kind === "blocked" ? `blocked:${i.action}` : i.kind));

describe("House levers", () => {
  it("does nothing when every lever is already right", () => {
    assert.deepEqual(decide(view()), []);
  });

  it("widens the spread a step per 5% of principal lost, one more in a fast market, never past 10%", () => {
    assert.equal(spreadFor(0, false).spread, wad(0.025));
    assert.equal(spreadFor(499, false).spread, wad(0.025));
    assert.equal(spreadFor(500, false).spread, wad(0.04));
    assert.equal(spreadFor(500, true).spread, wad(0.06));
    assert.equal(spreadFor(9_000, true).spread, wad(0.1));
  });

  it("steepens the skew with the same loss, and one step on a one-sided hour", () => {
    assert.equal(skewFor(0, false).skew, wad(0.05));
    assert.equal(skewFor(1_000, false).skew, wad(0.075));
    assert.equal(skewFor(0, true).skew, wad(0.06));
    assert.equal(skewFor(9_000, true).skew, wad(0.1));
    // Every step is a whole millionth, as the contract requires.
    for (const s of HOUSE_RULES.skewSteps) assert.equal(wad(s.skew) % 10n ** 12n, 0n);
  });

  it("reads a lean only over enough entries", () => {
    assert.equal(lean({ up: 8n * USDC, down: 0n, entries: 5 }), null);
    assert.deepEqual(lean({ up: 6n * USDC, down: 2n * USDC, entries: 6 }), { side: "Up", share: 0.75 });
    assert.deepEqual(lean({ up: 1n * USDC, down: 3n * USDC, entries: 8 }), { side: "Down", share: 0.75 });
  });

  it("at 6% down moves every asset's spread and skew, and only those", () => {
    const down = view({ nav: (28n * USDC * 94n) / 100n, anchorNav: (28n * USDC * 94n) / 100n });
    const intents = decide(down);
    assert.deepEqual(
      intents.map((i) => i.kind),
      ["spread", "spread", "spread", "skew", "skew", "skew"],
    );
    for (const i of intents) {
      if (i.kind === "spread") assert.equal(i.to, wad(0.04));
      if (i.kind === "skew") assert.equal(i.to, wad(0.06));
    }
  });

  it("steepens only the asset whose flow leaned 75% one way", () => {
    const flow = [
      { up: 3n * USDC, down: 1n * USDC, entries: 6 },
      { up: 3n * USDC, down: 2n * USDC, entries: 9 },
      { up: 0n, down: 0n, entries: 0 },
    ];
    const intents = decide(view({ flow }));
    assert.equal(intents.length, 1);
    const [skew] = intents;
    assert.ok(skew?.kind === "skew" && skew.asset === "BTC" && skew.to === wad(0.06));
    assert.match(skew.why, /75% of the last hour's 6 entries staked Up/);
  });

  it("holds new risk at 25% lost and takes it again only under 20%", () => {
    const at = (lossBps: number, houseHold: boolean) => {
      const nav = (28n * USDC * BigInt(10_000 - lossBps)) / 10_000n;
      return decide(view({ nav, anchorNav: nav, houseHold })).filter((i) => i.kind === "hold");
    };
    assert.deepEqual(at(2_400, false), []);
    assert.ok(at(2_500, false)[0]?.kind === "hold");
    assert.deepEqual(at(2_100, true), [], "no resume between 20% and 25%");
    const resume = at(1_900, true)[0];
    assert.ok(resume?.kind === "hold" && resume.held === false);
  });

  it("holds on a 15% fall in 24 h even with principal intact", () => {
    const hold = decide(view({ anchorNav: 34n * USDC })).find((i) => i.kind === "hold");
    assert.ok(hold?.kind === "hold" && hold.held);
  });

  it("lets a 24 h hold go once its anchor is a day old, though nothing rolled the anchor while held", () => {
    // Held on a fall from 34 to 28 (17.6% in 24 h); the vault only rolls its anchor on new risk, which a hold stops.
    const anchorAt = 1_800_000_000n;
    const nav = 28n * USDC;
    const at = (hoursLater: number) => {
      const nowS = Number(anchorAt) + hoursLater * 3_600;
      const anchorNav = liveAnchorNav(nav, 34n * USDC, anchorAt, nowS);
      return decide(view({ nav, anchorNav, houseHold: true })).find((i) => i.kind === "hold");
    };
    assert.equal(at(23.99), undefined, "still inside the day: stays held");
    const resume = at(24);
    assert.ok(resume?.kind === "hold" && resume.held === false);
  });

  it("refills its float from USDC, and says why when it can't", () => {
    assert.deepEqual(kinds(view({ hbar: 20 })), ["blocked:swap"]);
    assert.deepEqual(kinds(view({ hbar: 20, usdc: 5n * USDC, usdPerHbar: null })), ["blocked:swap"]);
    const [swap] = decide(view({ hbar: 20, usdc: 5n * USDC }));
    assert.ok(swap?.kind === "float");
    // 30 HBAR at $0.04331 is $1.2993; it accepts 1% less HBAR.
    assert.equal(swap.usdcIn, 1_299_300n);
    assert.ok(Math.abs(swap.minHbar - 30 * 0.99) < 1e-9);
    const [all] = decide(view({ hbar: 20, usdc: 1n * USDC }));
    assert.ok(all?.kind === "float" && all.usdcIn === 1n * USDC, "never more USDC than it has");
  });

  it("holds new risk near empty when the pool can't pay for its USDC, and not before", () => {
    const near = { hbar: 4, usdc: 5n * USDC };
    assert.ok(!decide(view(near)).some((i) => i.kind === "hold"), "it can still refill: keeps taking risk");
    const held = decide(view({ ...near, refillFails: true })).find((i) => i.kind === "hold");
    assert.ok(held?.kind === "hold" && held.held && /pool can't pay/.test(held.why));
    assert.ok(!decide(view({ hbar: 20, usdc: 5n * USDC, refillFails: true })).some((i) => i.kind === "hold"));
  });

  it("swaps only USDC worth more than the swap's gas, with one reason whatever the amount", () => {
    const small = [100_000n, 399_999n].map((usdc) => decide(view({ hbar: 20, usdc }))[0]);
    assert.deepEqual(
      small.map((i) => i?.kind === "blocked" && i.action),
      ["swap", "swap"],
    );
    assert.equal(small[0]?.why, small[1]?.why);
    const [enough] = decide(view({ hbar: 20, usdc: 400_000n }));
    assert.ok(enough?.kind === "float" && enough.usdcIn === 400_000n);
  });

  it("holds when the float is nearly gone and nothing can refill it", () => {
    assert.deepEqual(kinds(view({ hbar: 4 })), ["hold", "blocked:swap"]);
    assert.deepEqual(
      kinds(view({ hbar: 4, usdc: 300_000n })),
      ["hold", "blocked:swap"],
      "USDC too small to swap",
    );
    assert.deepEqual(kinds(view({ hbar: 4, usdc: 1n * USDC })), ["float"], "it refills instead");
  });

  it("moves σ only on a 15% change, from 300 returns, at most every 5 minutes", () => {
    const measured = (bps: number, samples = 360) =>
      SIGMA.map((s, i) => (i === 0 ? { sigmaBps: bps, samples } : { sigmaBps: s, samples: 360 }));
    assert.deepEqual(kinds(view({ measured: measured(Math.round(18_731 * 1.14)) })), []);
    assert.deepEqual(kinds(view({ measured: measured(Math.round(18_731 * 1.16), 299) })), []);
    const now = 1_800_000_000_000;
    const recent = [now - 299_000, null, null];
    assert.deepEqual(kinds(view({ measured: measured(25_000), sigmaChangedAtMs: recent })), []);
    const [sigma] = decide(view({ measured: measured(25_000) }));
    assert.ok(sigma?.kind === "sigma" && sigma.to === 25_000);
    const [clamped] = decide(view({ measured: measured(90_000) }));
    assert.ok(clamped?.kind === "sigma" && clamped.to === 30_000, "inside MAX_SIGMA_BPS");
  });

  it("resets HBAR's tilt at the σ it is about to set, in the same tick", () => {
    const measured = SIGMA.map((s, i) => ({ sigmaBps: i === 2 ? 7_000 : s, samples: 360 }));
    const intents = decide(view({ measured }));
    assert.deepEqual(
      intents.map((i) => (i.kind === "tilt" ? `tilt ${i.asset} ${i.cadence}` : i.kind)),
      ["sigma", "tilt HBAR 300", "tilt HBAR 900"],
    );
    const tilt5 = intents[1];
    // D38: HBAR 5 min at σ 70% is worth about 2¢ to Up.
    assert.ok(tilt5?.kind === "tilt" && tilt5.to === tiltFor(0.04331, HALF_STEP[2] ?? 0n, 7_000, 300).tilt);
    assert.ok(Number(tilt5.to) / 1e18 > 0.019 && Number(tilt5.to) / 1e18 < 0.023);
  });

  it("leaves the tilt alone on a stale price or a change under a quarter cent", () => {
    assert.deepEqual(
      decide(
        view({
          oracleUsd: [null, null, null],
          tilt: [
            [0n, 0n],
            [0n, 0n],
            [0n, 0n],
          ],
        }),
      ),
      [],
    );
    const near = view().tilt.map((row) => row.map((t) => t + wad(0.002)));
    assert.deepEqual(decide(view({ tilt: near })), []);
  });
});

describe("House pool (testnet)", () => {
  const range = { lowUsd: 0.0381, highUsd: 0.0506, liquidity: 1n };
  const spare = { tinybars: 10n * 100_000_000n, usdc: 5n * USDC };
  const tradeUsd = 1;
  const jobsWaiting = false;
  it("waits on an oracle older than 10 s", () => {
    assert.equal(
      decidePool({
        poolUsd: 0.05,
        oracleUsd: 0.04,
        oracleAgeMs: 10_001,
        range,
        spare,
        tradeUsd,
        jobsWaiting,
      }),
      null,
    );
  });
  it("trades back from 30 bps of drift, not before", () => {
    assert.equal(
      decidePool({
        poolUsd: 0.04343 * 1.0029,
        oracleUsd: 0.04343,
        oracleAgeMs: 500,
        range,
        spare,
        tradeUsd,
        jobsWaiting,
      }),
      null,
    );
    const trade = decidePool({
      poolUsd: 0.04343 * 1.0031,
      oracleUsd: 0.04343,
      oracleAgeMs: 500,
      range,
      spare,
      tradeUsd,
      jobsWaiting,
    });
    assert.equal(trade?.kind, "trade");
  });
  it("leaves a drift whose trade is worth less than its gas, with one reason whatever the size", () => {
    const small = [0.05, 0.39].map((usd) =>
      decidePool({
        poolUsd: 0.04343 * 1.006,
        oracleUsd: 0.04343,
        oracleAgeMs: 500,
        range,
        spare,
        tradeUsd: usd,
        jobsWaiting,
      }),
    );
    assert.deepEqual(
      small.map((d) => d?.kind),
      ["blocked", "blocked"],
    );
    assert.equal(small[0]?.why, small[1]?.why);
    assert.ok(small[0]?.checks.some((c) => c.name === "trade size" && !c.pass));
    const worth = decidePool({
      poolUsd: 0.04343 * 1.006,
      oracleUsd: 0.04343,
      oracleAgeMs: 500,
      range,
      spare,
      tradeUsd: 0.4,
      jobsWaiting,
    });
    assert.equal(worth?.kind, "trade");
  });
  it("trades a gap of 1% or more back whatever it is worth only while a job waits to swap", () => {
    const at = (jobs: boolean) =>
      decidePool({
        poolUsd: 0.04343 * 0.988,
        oracleUsd: 0.04343,
        oracleAgeMs: 500,
        range,
        spare,
        tradeUsd: 0.04,
        jobsWaiting: jobs,
      });
    assert.equal(at(false)?.kind, "blocked");
    assert.equal(at(true)?.kind, "trade");
  });
  it("sizes a trade back from our range's edge when the pool's price has left it (no liquidity there)", () => {
    const position = { tickLower: -32_400, tickUpper: -30_000, liquidity: 10n ** 12n };
    const lower = tickToSqrtPriceX96(position.tickLower);
    const upper = tickToSqrtPriceX96(position.tickUpper);
    const inside = (lower + upper) / 2n;
    // Priced below the range: free to its lower edge, then through our liquidity.
    const below = tradeStart({ liquidity: 0n, sqrtPriceX96: lower / 2n }, position);
    assert.deepEqual(below, { liquidity: position.liquidity, sqrtPriceX96: lower });
    const move = tradeToPrice(below.liquidity, below.sqrtPriceX96, inside, 1500);
    assert.ok(move.amountIn > 0n && move.tokenIn === "token1");
    // Above it, and right on the upper edge (where the position stops counting): from the upper edge.
    assert.equal(tradeStart({ liquidity: 0n, sqrtPriceX96: upper * 2n }, position)?.sqrtPriceX96, upper);
    assert.equal(tradeStart({ liquidity: 0n, sqrtPriceX96: upper }, position)?.sqrtPriceX96, upper);
    // A pool with liquidity trades from where it is; with none and no range of ours there is nothing to trade.
    assert.deepEqual(tradeStart({ liquidity: 7n, sqrtPriceX96: inside }, position), {
      liquidity: 7n,
      sqrtPriceX96: inside,
    });
    assert.equal(tradeStart({ liquidity: 0n, sqrtPriceX96: inside }, null), null);
  });

  it("moves the range before the oracle reaches an edge", () => {
    const move = decidePool({
      poolUsd: 0.0392,
      oracleUsd: 0.0392,
      oracleAgeMs: 500,
      range,
      spare,
      tradeUsd,
      jobsWaiting,
    });
    assert.equal(move?.kind, "move_range");
  });
  it("is blocked, with one reason whatever the prices, when it has nothing to sell the way the pool needs", () => {
    const noHbar = { tinybars: 0n, usdc: 5n * USDC };
    const dear = [1.004, 1.006].map((m) =>
      decidePool({
        poolUsd: 0.04343 * m,
        oracleUsd: 0.04343,
        oracleAgeMs: 500,
        range,
        spare: noHbar,
        tradeUsd,
        jobsWaiting,
      }),
    );
    assert.deepEqual(
      dear.map((d) => d?.kind),
      ["blocked", "blocked"],
    );
    assert.equal(dear[0]?.why, dear[1]?.why);
    // HBAR cheap in the pool is traded back with USDC, which it has.
    const cheap = decidePool({
      poolUsd: 0.04343 * 0.996,
      oracleUsd: 0.04343,
      oracleAgeMs: 500,
      range,
      spare: noHbar,
      tradeUsd,
      jobsWaiting,
    });
    assert.equal(cheap?.kind, "trade");
    const noUsdc = decidePool({
      poolUsd: 0.04343 * 0.996,
      oracleUsd: 0.04343,
      oracleAgeMs: 500,
      range,
      spare: { tinybars: spare.tinybars, usdc: 0n },
      tradeUsd: 0,
      jobsWaiting,
    });
    assert.equal(noUsdc?.kind, "blocked");
  });
});

describe("House levers over time", () => {
  const steeper = [wad(0.06), wad(0.05), wad(0.05)];
  const flowAt = (up: number, down: number, entries: number) => [
    { up: BigInt(Math.round(up * 1e6)), down: BigInt(Math.round(down * 1e6)), entries },
    { up: 0n, down: 0n, entries: 0 },
    { up: 0n, down: 0n, entries: 0 },
  ];

  it("keeps a one-sided step while the lean stays over the release band", () => {
    // 70% Up over 8 entries: under the 75% that steepens it, over the 65% that releases it.
    assert.deepEqual(decide(view({ skew: steeper, flow: flowAt(7, 3, 8) })), []);
    // The same hour from the base step doesn't steepen.
    assert.deepEqual(decide(view({ flow: flowAt(7, 3, 8) })), []);
    // 4 entries still hold it; 2 don't.
    assert.deepEqual(decide(view({ skew: steeper, flow: flowAt(3, 1, 4) })), []);
    const quiet = decide(view({ skew: steeper, flow: flowAt(2, 0, 2) }));
    assert.ok(quiet.length === 1 && quiet[0]?.kind === "skew" && quiet[0].to === wad(0.05));
  });

  it("lets go of the step once the lean falls under 65%", () => {
    const [release] = decide(view({ skew: steeper, flow: flowAt(6, 4, 10) }));
    assert.ok(release?.kind === "skew" && release.asset === "BTC" && release.to === wad(0.05));
  });

  it("leaves its prices alone while it holds with nothing open, and sets them as it resumes", () => {
    const drift = { sigmaBps: SIGMA.map((s) => s * 2), skew: steeper, flow: flowAt(0, 0, 0) };
    // Held for its float, nothing open: only the float is looked at (blocked: no USDC to swap).
    assert.deepEqual(kinds(view({ ...drift, houseHold: true, hbar: 4 })), ["blocked:swap"]);
    // A call still open can sell back at these prices: they move as usual.
    assert.deepEqual(kinds(view({ ...drift, houseHold: true, hbar: 4, reserved: USDC })), [
      "sigma",
      "sigma",
      "sigma",
      "skew",
      "blocked:swap",
    ]);
    // The tick it resumes, its prices are set first, then the hold is lifted.
    assert.deepEqual(kinds(view({ ...drift, houseHold: true })), ["sigma", "sigma", "sigma", "skew", "hold"]);
  });
});
