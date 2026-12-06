import assert from "node:assert/strict";
import { test } from "node:test";
import { sizeBuy } from "./dca";
import { planOrders } from "./orders";
import { statsFromCloses } from "./stats";

const flat = (price: number, hours = 168) => Array.from({ length: hours }, () => price);
const plan = { baseUsd: 5, minMul: 0.5, maxMul: 2, budgetLeftUsd: 150, floorUsd: 0.25 };

test("4% under the 7-day average buys 1.24× base", () => {
  const stats = statsFromCloses(flat(0.05), 7, 0);
  const p = sizeBuy(plan, stats, 0.048);
  assert.equal(p.action, "buy");
  assert.ok(Math.abs(p.mul - 1.24) < 1e-9);
  assert.ok(Math.abs(p.usd - 6.2) < 1e-9);
  assert.match(p.why, /4\.0% under its 7-day average/);
});

test("far over the average clamps to the owner's minimum, and under the floor it skips", () => {
  const stats = statsFromCloses(flat(0.05), 7, 0);
  const p = sizeBuy({ ...plan, baseUsd: 0.5, floorUsd: 0.3 }, stats, 0.0545);
  assert.equal(p.mul, 0.5);
  assert.equal(p.action, "skip");
  assert.equal(p.condition, "dca-under-floor");
});

test("a volatile last day takes 20% off the size", () => {
  const calm = flat(0.05, 144);
  const wild = Array.from({ length: 24 }, (_, i) => (i % 2 ? 0.052 : 0.048));
  const stats = statsFromCloses([...calm, ...wild], 7, 0);
  const p = sizeBuy(plan, stats, stats.average);
  assert.equal(p.volatility, "high");
  assert.ok(Math.abs(p.mul - 0.8) < 1e-6);
});

test("budget left caps the buy", () => {
  const stats = statsFromCloses(flat(0.05), 7, 0);
  const p = sizeBuy({ ...plan, budgetLeftUsd: 3 }, stats, 0.05);
  assert.equal(p.usd, 3);
});

const inputs = {
  sides: ["buy", "sell"] as ("buy" | "sell")[],
  sizeUsd: 1,
  buyBelowBps: 300,
  sellAboveBps: 300,
  moveAfterBps: 200,
};

test("places one order per side it trades", () => {
  const intents = planOrders(inputs, [], 0.05, null);
  assert.equal(intents.length, 2);
  const buy = intents.find((i) => i.kind === "place" && i.side === "buy");
  assert.ok(buy && buy.kind === "place" && Math.abs(buy.limit - 0.0485) < 1e-12);
});

test("moves an order once the price drifts past the threshold, and leaves it otherwise", () => {
  const open = [{ id: 7, side: "buy" as const, limit: 0.0485, left: 1, setFrom: 0.05 }];
  const still = planOrders({ ...inputs, sides: ["buy"] }, open, 0.0505, null);
  assert.equal(still.length, 0);
  const moved = planOrders({ ...inputs, sides: ["buy"] }, open, 0.0511, null);
  assert.equal(moved[0]?.kind, "move");
});

test("cancels an order on a side it no longer trades", () => {
  const open = [{ id: 9, side: "sell" as const, limit: 0.0515, left: 20, setFrom: 0.05 }];
  const intents = planOrders({ ...inputs, sides: ["buy"] }, open, 0.05, null);
  assert.deepEqual(
    intents.map((i) => i.kind),
    ["cancel", "place"],
  );
});
