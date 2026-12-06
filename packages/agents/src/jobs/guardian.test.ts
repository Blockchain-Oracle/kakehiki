import assert from "node:assert/strict";
import { test } from "node:test";
import { healthOf } from "@kakehiki/core";
import { planGuardian } from "./guardian";

// 20 HBAR at $0.05 against $0.70: health 20 × 0.05 × 0.77 ÷ 0.70 = 1.10, under a 1.25 trigger.
const loan = { collateralHbar: 20, debtUsd: 0.7, usdPerHbar: 0.05, lltv: 0.77 };
const state = {
  ...loan,
  health: healthOf(loan.collateralHbar, loan.debtUsd, loan.usdPerHbar, loan.lltv),
  usdcHeld: 5,
  usdcAllowed: 5,
  whbarHeld: 100,
  whbarAllowed: 100,
};
const terms = { trigger: 1.25, target: 1.5, perActionUsd: 2, budgetLeftUsd: 10, source: "both" as const };

test("under the trigger, both options reach the target and repaying wins the tie", () => {
  const p = planGuardian(terms, state);
  assert.equal(p.options.length, 2);
  for (const o of p.options) assert.ok(Math.abs(o.healthAfter - 1.5) < 0.01, `${o.kind} ${o.healthAfter}`);
  assert.equal(p.pick?.kind, "repay");
  // Debt at the target: 20 × 0.05 × 0.77 ÷ 1.5 = 0.51333; the 0.18667 need repays as whole cents, rounded up.
  assert.equal(p.pick?.usd, 0.19);
  assert.ok((p.pick?.healthAfter ?? 0) >= 1.5);
  assert.equal(p.condition, null);
});

test("a small size per action caps the repay short of the target, and topping up lifts more", () => {
  const p = planGuardian({ ...terms, perActionUsd: 0.1 }, { ...state, usdcAllowed: 0.05 });
  const repay = p.options.find((o) => o.kind === "repay");
  assert.equal(repay?.cappedBy, "allowance");
  assert.equal(p.pick?.kind, "top_up");
  assert.equal(p.pick?.cappedBy, "per-action");
  assert.equal(p.condition, "guardian-topup-short");
});

test("repay only never offers collateral, and with no USDC it can't act", () => {
  const p = planGuardian({ ...terms, source: "repay" }, { ...state, usdcHeld: 0 });
  assert.equal(p.options.length, 0);
  assert.equal(p.pick, null);
  assert.equal(p.condition, "guardian-cant-act");
});

test("under 1.00 it acts only when the action lifts health above 1.00", () => {
  const sinking = { ...state, usdPerHbar: 0.03, health: healthOf(20, 0.7, 0.03) };
  assert.ok(sinking.health < 1);
  const tiny = planGuardian({ ...terms, perActionUsd: 0.01 }, sinking);
  assert.equal(tiny.liquidatable, true);
  assert.equal(tiny.pick, null);
  const enough = planGuardian(terms, sinking);
  assert.ok((enough.pick?.healthAfter ?? 0) > 1);
});
