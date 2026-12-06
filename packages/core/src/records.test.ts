import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type DecisionFields,
  decisionRecord,
  MAX_RECORD_BYTES,
  MAX_WHY_CHARS,
  MIN_WHY_CHARS,
} from "./records";

const HASH = `0x${"ab".repeat(32)}` as const;
const bytes = (s: string) => new TextEncoder().encode(s).length;

function fields(checks: number, why: string): DecisionFields {
  return {
    agent: "0.0.11755523",
    n: 12,
    ts: 1_796_525_312_068,
    outcome: "act",
    action: "guardian_repay",
    market: "HBAR/USDC loan · Morpho",
    size: "0.25",
    px: "0.050861",
    why,
    checks: Array.from({ length: checks }, (_, i) => ({
      name: `health vs your trigger ${i}`,
      limit: "< 1.60",
      value: "1.57 · $3.74",
      pass: true,
    })),
    feeds: [{ src: "chainlink:HBAR/USD", price: "0.05086093", ms: 1_796_525_312_068 }],
    inputs: HASH,
    model: "claude-sonnet-5-5",
    effort: "low",
    chance: null,
    news: HASH,
    mem: HASH,
  };
}

describe("decisionRecord", () => {
  it("keeps a short record whole", () => {
    const why = "Health 1.57 is under your 1.60 trigger: repay $0.05 lifts it to 1.75";
    const record = decisionRecord(fields(2, why), HASH);
    assert.equal(JSON.parse(record).why, why);
  });

  it("gives the rationale up so a record with many checks fits one chunk, the same bytes every time", () => {
    const why = "x".repeat(400);
    const a = decisionRecord(fields(3, why), HASH);
    const b = decisionRecord(fields(3, why), HASH);
    assert.equal(a, b);
    assert.ok(bytes(a) <= MAX_RECORD_BYTES);
    const kept = JSON.parse(a).why as string;
    assert.ok(kept.length < MAX_WHY_CHARS);
    assert.ok(kept.length >= MIN_WHY_CHARS);
    assert.ok(kept.endsWith("…"));
  });

  it("still refuses a record that can't fit even with its rationale at the floor", () => {
    assert.throws(() => decisionRecord(fields(14, "y".repeat(300)), HASH), /one HCS chunk/);
  });
});
