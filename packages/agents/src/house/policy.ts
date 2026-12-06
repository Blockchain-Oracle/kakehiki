import { ASSETS, type Asset, CADENCES, type Check, HOUSE_RULES, MARKET, quote } from "@kakehiki/core";

const WAD = 10n ** 18n;
const BPS = 10_000n;

/** What the House reads before it decides: the vault, the book's levers, its own account, and the market. */
export interface HouseView {
  nowMs: number;
  /** Vault money in USDC base units. */
  nav: bigint;
  principal: bigint;
  /** The vault's NAV 24 h ago, its drawdown anchor. */
  anchorNav: bigint;
  houseHold: boolean;
  /** USDC the vault holds for open rounds: above zero while any call is open (and can sell back). */
  reserved: bigint;
  /** Per asset, in `ASSETS` order: σ on chain (bps) and the spread on chain (WAD). */
  sigmaBps: readonly number[];
  spread: readonly bigint[];
  /** σ measured from the oracle (bps, annualised), with how many returns it rests on. */
  measured: readonly { sigmaBps: number | null; samples: number }[];
  /** The oracle's distance from a Chainlink answer under 10 minutes old, or null when there is none. */
  deviationBps: readonly (number | null)[];
  /** When σ last changed on chain per asset (ms), or null if never by the House. */
  sigmaChangedAtMs: readonly (number | null)[];
  /** The skew ceiling on chain per asset (WAD). */
  skew: readonly bigint[];
  /** Each asset's entries over the last `HOUSE_RULES.oneSided.windowS`: stake on each side (USDC units) and count. */
  flow: readonly { up: bigint; down: bigint; entries: number }[];
  /** The next lane's tie tilt on chain (WAD), per asset then per cadence in `CADENCES` order. */
  tilt: readonly (readonly bigint[])[];
  /** Half the feed's price step per asset, dollars as WAD (`RoundBook.halfStep`). */
  halfStep: readonly bigint[];
  /** Each asset's oracle price in dollars, or null when it is older than the tilt rule allows. */
  oracleUsd: readonly (number | null)[];
  /** The House account's HBAR float and its USDC. */
  hbar: number;
  usdc: bigint;
  /** The oracle's HBAR price in dollars, for sizing a float swap, or null when it is stale. */
  usdPerHbar: number | null;
  /** A dry run of the float swap just failed: the pool can't pay the HBAR within the slippage (too little in it). */
  refillFails: boolean;
}

interface Base {
  why: string;
  checks: Check[];
}

export type Intent =
  | (Base & { kind: "sigma"; asset: Asset; from: number; to: number })
  | (Base & { kind: "spread"; asset: Asset; from: bigint; to: bigint })
  | (Base & { kind: "skew"; asset: Asset; from: bigint; to: bigint })
  | (Base & { kind: "tilt"; asset: Asset; cadence: number; from: bigint; to: bigint })
  | (Base & { kind: "hold"; held: boolean })
  | (Base & { kind: "float"; usdcIn: bigint; minHbar: number })
  /** It wanted to act and couldn't: written as a blocked decision so the reason is on the record. */
  | (Base & { kind: "blocked"; action: string; market: string | null });

const pct = (bps: number | bigint) => `${(Number(bps) / 100).toFixed(2)}%`;
const wad = (fraction: number) => (BigInt(Math.round(fraction * 1e6)) * WAD) / 1_000_000n;
const wadPct = (value: bigint) => `${(Number((value * 10_000n) / WAD) / 100).toFixed(2)}%`;

/** What the vault has lost of its principal, in bps (0 when it is up). */
export function lossBps(nav: bigint, principal: bigint): number {
  return principal > 0n && nav < principal ? Number(((principal - nav) * BPS) / principal) : 0;
}

/** How far NAV fell from its 24 h anchor, in bps (0 when it rose). */
export function drawdown24hBps(nav: bigint, anchorNav: bigint): number {
  return anchorNav > 0n && nav < anchorNav ? Number(((anchorNav - nav) * BPS) / anchorNav) : 0;
}

/** The spread for a loss of principal, one step wider in a fast market, never past the last step. */
export function spreadFor(loss: number, fastMarket: boolean): { spread: bigint; step: number } {
  const steps = HOUSE_RULES.spreadSteps;
  let step = 0;
  for (const [i, s] of steps.entries()) if (loss >= s.lossBps) step = i;
  if (fastMarket) step = Math.min(step + 1, steps.length - 1);
  const chosen = steps[step];
  if (!chosen) throw new Error("No spread steps");
  return { spread: wad(chosen.spread), step };
}

/** The skew ceiling for a loss of principal, one step steeper when the asset's flow is one-sided. */
export function skewFor(loss: number, oneSided: boolean): { skew: bigint; step: number } {
  const steps = HOUSE_RULES.skewSteps;
  let step = 0;
  for (const [i, s] of steps.entries()) if (loss >= s.lossBps) step = i;
  if (oneSided) step = Math.min(step + 1, steps.length - 1);
  const chosen = steps[step];
  if (!chosen) throw new Error("No skew steps");
  return { skew: wad(chosen.skew), step };
}

/** The side an asset's flow leans to and its share of the stake, or null under a minimum of entries (the rule's). */
export function lean(
  flow: {
    up: bigint;
    down: bigint;
    entries: number;
  },
  minEntries: number = HOUSE_RULES.oneSided.minEntries,
): { side: "Up" | "Down"; share: number } | null {
  const total = flow.up + flow.down;
  if (flow.entries < minEntries || total === 0n) return null;
  const up = Number((flow.up * 10_000n) / total) / 10_000;
  return up >= 0.5 ? { side: "Up", share: up } : { side: "Down", share: 1 - up };
}

/**
 * The House's pricing and safety choices for this tick; empty when everything is already where it should be. While it
 * holds new risk with nothing open, its prices price nothing (no new call, no sell-back), so it leaves σ, spread, skew
 * and tilt where they are and spends no HBAR on them; it sets them in the tick it takes new risk again, before it
 * resumes.
 */
export function decide(view: HouseView): Intent[] {
  const intents: Intent[] = [];
  const loss = lossBps(view.nav, view.principal);
  const drawdown = drawdown24hBps(view.nav, view.anchorNav);
  const hold = holdIntent(view, loss, drawdown);
  const resuming = hold?.kind === "hold" && !hold.held;
  const pricing = !view.houseHold || view.reserved > 0n || resuming;

  for (const [i, asset] of pricing ? ASSETS.entries() : []) {
    const sigma = sigmaIntent(view, i, asset);
    if (sigma) intents.push(sigma);
    // At the σ about to be set, so the tilt it implies follows it in the same tick.
    const sigmaBps = sigma?.kind === "sigma" ? sigma.to : view.sigmaBps[i];
    for (const [c, cadence] of Object.values(CADENCES).entries()) {
      const tilt = sigmaBps === undefined ? null : tiltIntent(view, i, asset, c, cadence, sigmaBps);
      if (tilt) intents.push(tilt);
    }

    const deviation = view.deviationBps[i] ?? null;
    const fast = deviation !== null && Math.abs(deviation) >= HOUSE_RULES.fastMarketBps;
    const { spread, step } = spreadFor(loss, fast);
    const current = view.spread[i] ?? wad(MARKET.baseSpread);
    if (spread !== current) {
      intents.push({
        kind: "spread",
        asset,
        from: current,
        to: spread,
        why:
          `${asset} spread ${wadPct(current)} → ${wadPct(spread)}: the vault is ${loss > 0 ? `down ${pct(loss)}` : "not down"} on its principal` +
          (fast
            ? `, and ${asset}'s oracle is ${pct(Math.abs(deviation ?? 0))} from Chainlink (a fast market)`
            : ""),
        checks: [
          { name: "loss of principal", limit: `step ${step}`, value: pct(loss), pass: true },
          {
            name: "fast market",
            limit: `${pct(HOUSE_RULES.fastMarketBps)} from Chainlink`,
            value: deviation === null ? "no fresh Chainlink" : pct(Math.abs(deviation)),
            pass: !fast,
          },
          {
            name: "spread bounds",
            limit: `${pct(MARKET.baseSpread * 10_000)}–${pct(MARKET.maxSpread * 10_000)}`,
            value: wadPct(spread),
            pass: true,
          },
        ],
      });
    }
  }

  for (const [i, asset] of pricing ? ASSETS.entries() : []) {
    const skew = skewIntent(view, i, asset, loss);
    if (skew) intents.push(skew);
  }

  if (hold) intents.push(hold);
  const float = floatIntent(view);
  if (float) intents.push(float);
  return intents;
}

/** What a tie is worth to Up on the next lane (D38), clamped to `[0, MAX_TILT]`, as WAD; and the unclamped value. */
export function tiltFor(
  usd: number,
  halfStep: bigint,
  sigmaBps: number,
  cadenceS: number,
): { tilt: bigint; raw: number } {
  const raw = quote.tieTilt(usd, Number(halfStep) / 1e18, sigmaBps / 10_000, cadenceS);
  return { tilt: wad(Math.min(Math.max(raw, 0), MARKET.maxTilt)), raw };
}

const cents = (value: bigint | number) =>
  `${((typeof value === "bigint" ? Number(value) / 1e18 : value) * 100).toFixed(2)}¢`;

function tiltIntent(
  view: HouseView,
  i: number,
  asset: Asset,
  c: number,
  cadence: number,
  sigmaBps: number,
): Intent | null {
  const usd = view.oracleUsd[i];
  const halfStep = view.halfStep[i];
  const current = view.tilt[i]?.[c];
  if (usd === null || usd === undefined || halfStep === undefined || current === undefined) return null;
  const { tilt, raw } = tiltFor(usd, halfStep, sigmaBps, cadence);
  const change = tilt > current ? tilt - current : current - tilt;
  if (Number(change) / 1e18 < HOUSE_RULES.tilt.changeWad) return null;
  return {
    kind: "tilt",
    asset,
    cadence,
    from: current,
    to: tilt,
    why:
      `${asset} ${cadence / 60}-min next lane: Up wins ties, worth ${cents(raw)} at $${usd} with a $${Number(halfStep) / 1e18} ` +
      `half step and σ ${pct(sigmaBps)}; tilt ${cents(current)} → ${cents(tilt)}`,
    checks: [
      {
        name: "oracle age",
        limit: `≤ ${HOUSE_RULES.tilt.oracleMaxAgeS} s`,
        value: "fresh",
        pass: true,
      },
      { name: "change", limit: `≥ ${cents(HOUSE_RULES.tilt.changeWad)}`, value: cents(change), pass: true },
      {
        name: "tilt bounds",
        limit: `0–${cents(MARKET.maxTilt)}`,
        value: cents(raw),
        pass: raw >= 0 && raw <= MARKET.maxTilt,
      },
    ],
  };
}

function skewIntent(view: HouseView, i: number, asset: Asset, loss: number): Intent | null {
  const flow = view.flow[i] ?? { up: 0n, down: 0n, entries: 0 };
  const { minEntries, share, windowS, releaseShare, releaseEntries } = HOUSE_RULES.oneSided;
  const current = view.skew[i] ?? wad(MARKET.baseSkew);
  // Already a step steeper for a one-sided hour: it keeps that step while the lean holds above the release band.
  const steeper = skewFor(loss, true).skew;
  const wasOneSided = current === steeper && steeper !== skewFor(loss, false).skew;
  const leaning = lean(flow, wasOneSided ? releaseEntries : minEntries);
  const oneSided = leaning !== null && leaning.share >= (wasOneSided ? releaseShare : share);
  const { skew, step } = skewFor(loss, oneSided);
  if (skew === current) return null;
  return {
    kind: "skew",
    asset,
    from: current,
    to: skew,
    why:
      `${asset} skew ceiling ${wadPct(current)} → ${wadPct(skew)}: the vault is ${loss > 0 ? `down ${pct(loss)}` : "not down"} on its principal` +
      (oneSided && leaning
        ? `, and ${Math.round(leaning.share * 100)}% of the last hour's ${flow.entries} entries staked ${leaning.side}`
        : ""),
    checks: [
      { name: "loss of principal", limit: `step ${step}`, value: pct(loss), pass: true },
      {
        name: "one-sided flow",
        limit: wasOneSided
          ? `≥ ${releaseShare * 100}% one side over ≥ ${releaseEntries} entries in ${windowS / 60} min to stay steeper`
          : `< ${share * 100}% one side over ≥ ${minEntries} entries in ${windowS / 60} min`,
        value: leaning
          ? `${Math.round(leaning.share * 100)}% ${leaning.side} of ${flow.entries}`
          : `${flow.entries} entries`,
        pass: !oneSided,
      },
      {
        name: "skew bounds",
        limit: `${pct(MARKET.baseSkew * 10_000)}–${pct(MARKET.maxSkew * 10_000)}`,
        value: wadPct(skew),
        pass: true,
      },
    ],
  };
}

function sigmaIntent(view: HouseView, i: number, asset: Asset): Intent | null {
  const rules = HOUSE_RULES.sigma;
  const measured = view.measured[i];
  const current = view.sigmaBps[i];
  if (
    !measured ||
    current === undefined ||
    measured.sigmaBps === null ||
    measured.samples < rules.minSamples
  ) {
    return null;
  }
  const target = Math.min(Math.max(Math.round(measured.sigmaBps), MARKET.minSigmaBps), MARKET.maxSigmaBps);
  const changeBps = Math.round((Math.abs(target - current) * 10_000) / current);
  if (changeBps < rules.changeBps) return null;
  const changedAt = view.sigmaChangedAtMs[i] ?? null;
  const sinceS = changedAt === null ? null : (view.nowMs - changedAt) / 1000;
  if (sinceS !== null && sinceS < rules.minIntervalS) return null;
  return {
    kind: "sigma",
    asset,
    from: current,
    to: target,
    why: `${asset} σ ${pct(current)} → ${pct(target)}: measured over the last hour from ${measured.samples} ten-second oracle returns`,
    checks: [
      { name: "returns", limit: `≥ ${rules.minSamples}`, value: String(measured.samples), pass: true },
      { name: "change", limit: `≥ ${pct(rules.changeBps)}`, value: pct(changeBps), pass: true },
      {
        name: "since last change",
        limit: `≥ ${rules.minIntervalS} s`,
        value: sinceS === null ? "never" : `${Math.round(sinceS)} s`,
        pass: true,
      },
      {
        name: "σ bounds",
        limit: `${pct(MARKET.minSigmaBps)}–${pct(MARKET.maxSigmaBps)}`,
        value: pct(target),
        pass: target === Math.round(measured.sigmaBps),
      },
    ],
  };
}

const usdcUsd = (micro: bigint) => Number(micro) / 1e6;
/** Whether this much USDC is worth a gas-paid swap (`HOUSE_RULES.minTradeUsd`). */
const worthATrade = (micro: bigint) => usdcUsd(micro) >= HOUSE_RULES.minTradeUsd;

function holdIntent(view: HouseView, loss: number, drawdown: number): Intent | null {
  const rules = HOUSE_RULES.hold;
  const noFuel =
    view.hbar < HOUSE_RULES.float.criticalHbar &&
    (!worthATrade(view.usdc) || view.usdPerHbar === null || view.refillFails);
  const checks: Check[] = [
    {
      name: "loss of principal",
      limit: `< ${pct(view.houseHold ? rules.resumeLossBps : rules.lossBps)}`,
      value: pct(loss),
      pass: true,
    },
    {
      name: "24 h drawdown",
      limit: `< ${pct(view.houseHold ? rules.resumeDrawdown24hBps : rules.drawdown24hBps)}`,
      value: pct(drawdown),
      pass: true,
    },
    {
      name: "HBAR float",
      limit: `≥ ${HOUSE_RULES.float.criticalHbar} HBAR, or $${HOUSE_RULES.minTradeUsd.toFixed(2)} of USDC to refill it`,
      value: `${view.hbar.toFixed(2)} HBAR`,
      pass: !noFuel,
    },
  ];
  const [lossCheck, drawdownCheck] = checks;
  if (!lossCheck || !drawdownCheck) return null;
  if (!view.houseHold) {
    lossCheck.pass = loss < rules.lossBps;
    drawdownCheck.pass = drawdown < rules.drawdown24hBps;
    if (lossCheck.pass && drawdownCheck.pass && !noFuel) return null;
    const reasons = [
      !lossCheck.pass && `the vault is down ${pct(loss)} on its principal`,
      !drawdownCheck.pass && `NAV fell ${pct(drawdown)} in 24 h`,
      noFuel &&
        (view.refillFails
          ? `its HBAR float is ${view.hbar.toFixed(2)} and our pool can't pay HBAR for its USDC`
          : `its HBAR float is ${view.hbar.toFixed(2)} with no USDC worth a swap to refill it`),
    ].filter(Boolean);
    return { kind: "hold", held: true, why: `Holding new risk: ${reasons.join("; ")}`, checks };
  }
  lossCheck.pass = loss < rules.resumeLossBps;
  drawdownCheck.pass = drawdown < rules.resumeDrawdown24hBps;
  if (!lossCheck.pass || !drawdownCheck.pass || noFuel) return null;
  return {
    kind: "hold",
    held: false,
    why: `Taking new risk again: the vault is ${loss > 0 ? `down ${pct(loss)}` : "not down"}, ${pct(drawdown)} off its 24 h high, and the float is ${view.hbar.toFixed(2)} HBAR`,
    checks,
  };
}

function floatIntent(view: HouseView): Intent | null {
  const rules = HOUSE_RULES.float;
  if (view.hbar >= rules.lowHbar) return null;
  const checks: Check[] = [
    {
      name: "HBAR float",
      limit: `≥ ${rules.lowHbar} HBAR`,
      value: `${view.hbar.toFixed(2)} HBAR`,
      pass: false,
    },
    {
      name: "USDC to swap",
      limit: `≥ $${HOUSE_RULES.minTradeUsd.toFixed(2)}`,
      value: `$${usdcUsd(view.usdc).toFixed(2)}`,
      pass: worthATrade(view.usdc),
    },
    {
      name: "oracle HBAR price",
      limit: "fresh",
      value: view.usdPerHbar === null ? "stale" : `$${view.usdPerHbar}`,
      pass: view.usdPerHbar !== null,
    },
  ];
  if (!worthATrade(view.usdc) || view.usdPerHbar === null) {
    return {
      kind: "blocked",
      action: "swap",
      market: "USDC→HBAR",
      why:
        view.usdc === 0n
          ? "Float low and no USDC to swap: earning it from settlement fees"
          : !worthATrade(view.usdc)
            ? "Float low and its USDC is worth less than a swap's gas: it waits for more from settlement fees"
            : "Float low but the oracle's HBAR price is stale",
      checks,
    };
  }
  const wantHbar = rules.targetHbar - view.hbar;
  // Rounded to a thousandth of a unit first, so float noise (30 × 0.04331 = 1.2993000000000002) can't add one.
  const usdcNeeded = BigInt(Math.ceil(Math.round(wantHbar * view.usdPerHbar * 1e9) / 1e3));
  const usdcIn = usdcNeeded < view.usdc ? usdcNeeded : view.usdc;
  const hbarOut = Number(usdcIn) / 1e6 / view.usdPerHbar;
  const minHbar = hbarOut * (1 - rules.slippageBps / 10_000);
  return {
    kind: "float",
    usdcIn,
    minHbar,
    why: `Float ${view.hbar.toFixed(2)} HBAR is under ${rules.lowHbar}: swapping ${(Number(usdcIn) / 1e6).toFixed(2)} USDC for about ${hbarOut.toFixed(2)} HBAR`,
    checks,
  };
}
