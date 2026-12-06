/**
 * One News trader decision on live data, nothing sent: Supra's prices, the book's next-round prices on testnet, the
 * six feeds' headlines, then the cheap check and the decision with the gate's ruling. Prints the thinking cost.
 *   set -a; . ~/.secrets/kakehiki/app.env; set +a; cd apps/worker && pnpm exec tsx src/spike/brain-check.ts
 */
import {
  type DecisionContext,
  decideCall,
  findTriggers,
  readFeeds,
  rule,
  type SeriesView,
  worthDeciding,
} from "@kakehiki/agents";
import { ASSETS, currentDeployment, roundBookAbi, SUPRA_PAIRS } from "@kakehiki/core";
import { fetchSupraProof, publicClient } from "@kakehiki/hedera";
import type { Hex } from "viem";

const network = "testnet";
const dep = currentDeployment(network);
if (!dep) throw new Error("no deployment");
const now = Date.now();
const proof = await fetchSupraProof(
  network,
  ASSETS.map((a) => SUPRA_PAIRS[a]),
);
const assets = ASSETS.map((asset) => {
  const o = proof.observations.find((x) => x.pair === SUPRA_PAIRS[asset]);
  if (!o) throw new Error(asset);
  return {
    asset,
    price: Number(o.price) / 10 ** o.decimals,
    ms: o.timestampMs,
    move5mBps: 0,
    move15mBps: 0,
    move60mBps: 0,
  };
});
const series: SeriesView[] = [];
for (const asset of ["BTC", "ETH"] as const)
  for (const [cadence, s] of [
    ["5m", 300],
    ["15m", 900],
  ] as const) {
    const q = (up: boolean) =>
      publicClient(network).readContract({
        address: dep.contracts.RoundBook.address as Hex,
        abi: roundBookAbi,
        functionName: "quoteNext",
        args: [ASSETS.indexOf(asset), BigInt(s), up],
      }) as Promise<bigint>;
    const startS = (Math.floor(now / 1000 / s) + 1) * s;
    series.push({
      asset,
      cadence,
      startS,
      closesS: startS - 10,
      up: Number(await q(true)) / 1e18,
      down: Number(await q(false)) / 1e18,
      calledAlready: false,
    });
  }
const { headlines, failed } = await readFeeds();
const { triggers, fresh } = findTriggers(
  now,
  {
    assets: ["BTC", "ETH"],
    cadences: ["5m", "15m"],
    sources: ["coindesk", "theblock", "cointelegraph", "decrypt", "bitcoinmagazine", "defiant"],
    moveBps: 30,
    persona: "careful",
    instructions: "",
  },
  assets,
  headlines,
  { seenHeadlines: [], priceAtDecision: {} },
);
const ctx: DecisionContext = {
  nowMs: now,
  agent: { name: "Test Reader", persona: "careful", instructions: "", autonomy: "auto" },
  assets: assets.filter((a) => a.asset !== "HBAR"),
  series,
  headlines: fresh,
  limits: {
    perTradeUsd: 0.5,
    perDayUsd: 2,
    askAboveUsd: null,
    stopAfterLosses: null,
    lossStreak: 0,
    spentTodayUsd: 0,
    minStakeUsd: 0.3,
    houseTradeCapUsd: 0.56,
    ownerUsdc: 4,
    ownerAllowance: 2,
  },
  memory: { knows: [], saw: [], learned: [] },
  triggers: triggers.slice(0, 5),
};
console.log("feeds failed:", failed, "· fresh:", fresh.length, "· triggers:", triggers.length);
console.log(
  "series:",
  series.map((s) => `${s.asset} ${s.cadence} up ${s.up.toFixed(3)} down ${s.down.toFixed(3)}`).join(" | "),
);
const triage = await worthDeciding(ctx);
console.log(
  "check:",
  triage.worth,
  triage.reason,
  triage.usage.costUsd.toFixed(5),
  `${triage.usage.ms} ms`,
  triage.usage.inputTokens,
  triage.usage.outputTokens,
);
const made = await decideCall(ctx);
console.log("verdict:", JSON.stringify(made.verdict));
console.log(
  "decide:",
  made.usage.costUsd.toFixed(5),
  `${made.usage.ms} ms`,
  made.usage.inputTokens,
  made.usage.cachedTokens,
  made.usage.outputTokens,
);
const ruling = rule(ctx, made.verdict, { floatHbar: 5, houseHolding: false });
console.log("ruling:", ruling.outcome, ruling.condition, ruling.why);
for (const c of ruling.checks)
  console.log(`  ${c.pass ? "PASS" : "FAIL"} ${c.name}: ${c.value} (limit ${c.limit}, ${c.enforcer})`);
