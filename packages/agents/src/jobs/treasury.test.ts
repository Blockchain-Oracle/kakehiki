import assert from "node:assert/strict";
import { test } from "node:test";
import { planTreasury } from "./treasury";

const terms = {
  targetUsdcPct: 60,
  driftPct: 10,
  maxMoveUsd: 5,
  keepHbar: 3,
  minMoveUsd: 0.5,
  allowanceUsd: 50,
};

test("inside the drift band it proposes nothing", () => {
  // 100 HBAR at $0.10 = $10 and $14 USDC: 58.3% USDC, 1.7 points off a 60% target.
  const plan = planTreasury(terms, { hbar: 100, usdc: 14, usdPerHbar: 0.1, usdcAllowed: 0 });
  assert.equal(plan.pick, null);
  assert.equal(plan.condition, "treasury-in-band");
});

test("too little USDC: it sells HBAR toward the target, capped by the max move", () => {
  // 200 HBAR at $0.10 = $20 and $0 USDC: 0% USDC; reaching 60% takes $12, capped at $5.
  const plan = planTreasury(terms, { hbar: 200, usdc: 0, usdPerHbar: 0.1, usdcAllowed: 0 });
  assert.equal(plan.pick?.kind, "swap");
  if (plan.pick?.kind !== "swap") return;
  assert.equal(plan.pick.from, "HBAR");
  assert.equal(plan.pick.usd, 5);
  assert.equal(plan.pick.cappedBy, "max-move");
  assert.ok(Math.abs(plan.pick.hbar - 50) < 1e-9);
  assert.ok(Math.abs(plan.pick.shareAfter - 25) < 1e-9);
});

test("it never sells the HBAR kept for fees", () => {
  // 5 HBAR at $0.10 and $0 USDC: only 2 HBAR ($0.20) above the 3 kept, under the $0.50 worth a proposal.
  const plan = planTreasury(terms, { hbar: 5, usdc: 0, usdPerHbar: 0.1, usdcAllowed: 0 });
  assert.equal(plan.pick, null);
  assert.equal(plan.condition, "treasury-keep-hbar");
});

test("too much USDC with no allowance: it proposes the router's allowance first", () => {
  // 10 HBAR at $0.10 = $1 and $9 USDC: 90% USDC, 30 points over; $3 to move, the router allowed nothing.
  const plan = planTreasury(terms, { hbar: 10, usdc: 9, usdPerHbar: 0.1, usdcAllowed: 0 });
  assert.equal(plan.pick?.kind, "allowance");
  if (plan.pick?.kind !== "allowance") return;
  assert.equal(plan.pick.usd, 50);
  assert.equal(plan.pick.forSwapUsd, 3);
});

test("too much USDC with the allowance in place: it swaps USDC for HBAR", () => {
  const plan = planTreasury(terms, { hbar: 10, usdc: 9, usdPerHbar: 0.1, usdcAllowed: 50 });
  assert.equal(plan.pick?.kind, "swap");
  if (plan.pick?.kind !== "swap") return;
  assert.equal(plan.pick.from, "USDC");
  assert.equal(plan.pick.usd, 3);
  assert.ok(Math.abs(plan.pick.shareAfter - 60) < 1e-9);
});

test("its owner's day cap shrinks the swap, and stops it once used", () => {
  const capped = planTreasury(
    { ...terms, dayLeftUsd: 2 },
    { hbar: 200, usdc: 0, usdPerHbar: 0.1, usdcAllowed: 0 },
  );
  assert.equal(capped.pick?.kind === "swap" ? capped.pick.usd : null, 2);
  const used = planTreasury(
    { ...terms, dayLeftUsd: 0.2 },
    { hbar: 200, usdc: 0, usdPerHbar: 0.1, usdcAllowed: 0 },
  );
  assert.equal(used.pick, null);
  assert.equal(used.condition, "agent-limit-day");
});
