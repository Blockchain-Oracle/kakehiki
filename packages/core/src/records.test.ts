import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type DecisionFields,
  decisionRecord,
  type ExecutionFields,
  executionRecord,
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

  it("names each check with whether it passed when limits and values would not fit", () => {
    const why = "y".repeat(300);
    const record = decisionRecord(fields(4, why), HASH);
    assert.ok(bytes(record) <= MAX_RECORD_BYTES);
    const parsed = JSON.parse(record);
    assert.equal(parsed.checks.length, 4);
    assert.deepEqual(Object.keys(parsed.checks[0]), ["name", "pass"]);
    // A shorter form of the checks starts the rationale again from its full length.
    assert.ok((parsed.why as string).length > MIN_WHY_CHARS);
    assert.equal(record, decisionRecord(fields(4, why), HASH));
  });

  it("fits a News trader's call: eleven gate checks, its feeds, model, chance, headlines and memory", () => {
    const gate = [
      ["round open for calls", "closes 11:20:00", "212 s left"],
      ["one call per round", "1", "0"],
      ["minimum stake", "$0.10", "$1.00"],
      ["per trade (AgentPolicy)", "$1.00", "$1.00"],
      ["today's budget (AgentPolicy)", "$5.00", "$2.00 + $1.00"],
      ["owner's allowance to the vault (Hedera)", "$1.00", "$4.00"],
      ["owner's USDC", "$1.00", "$9.98"],
      ["House per-trade cap", "$1.00", "$1.00"],
      ["House taking new risk", "yes", "yes"],
      ["HBAR for fees", "1 HBAR", "3.86 HBAR"],
      ["price fresh (Supra)", "< 60 s", "4 s"],
    ];
    const f: DecisionFields = {
      ...fields(0, `BTC broke ${"above its hourly range on two headlines about ETF inflows; ".repeat(4)}`),
      action: "call_up",
      market: "BTC 5 min round of 11:15–11:20",
      size: "1.00",
      px: "97412.55",
      checks: gate.map(([name, limit, value]) => ({ name, limit, value, pass: true }) as never),
      feeds: [
        { src: "supra:BTC/USDT", price: "97412.55120000", ms: 1_796_525_312_068 },
        { src: "chainlink:BTC/USD", price: "97409.10000000", ms: 1_796_525_311_000 },
      ],
      model: "claude-sonnet-5-5",
      effort: "medium",
      chance: 0.62,
    };
    const record = decisionRecord(f, HASH);
    assert.ok(bytes(record) <= MAX_RECORD_BYTES);
    const checks = JSON.parse(record).checks;
    const count = Array.isArray(checks) ? checks.length : checks.n;
    assert.equal(count, 11);
  });

  it("counts the checks and names the failed ones as the last form", () => {
    const f = fields(30, "z".repeat(300));
    f.checks[4] = { ...f.checks[4], pass: false } as never;
    const parsed = JSON.parse(decisionRecord(f, HASH));
    assert.deepEqual(parsed.checks, { n: 30, failed: ["health vs your trigger 4"] });
  });

  it("still refuses a record that can't fit in any form", () => {
    assert.throws(
      () => decisionRecord({ ...fields(2, "why"), market: "m".repeat(1100) }, HASH),
      /one HCS chunk/,
    );
  });
});

describe("executionRecord", () => {
  const exec = (fill: string): ExecutionFields => ({
    agent: "0.0.11754945",
    ref: 7,
    ts: 1_796_525_312_068,
    status: "refused",
    tx: "0.0.11754945@1796525312.068000000",
    fee: "0.021400",
    fill,
  });

  it("keeps a short fill whole", () => {
    assert.equal(JSON.parse(executionRecord(exec("Cancelled #4"), HASH)).fill, "Cancelled #4");
  });

  it("clips a contract's long refusal to fit one chunk, the same bytes every time", () => {
    const fill = `refused: ${"execution reverted: OrderVault: price outside the band · ".repeat(30)}`;
    const a = executionRecord(exec(fill), HASH);
    assert.equal(a, executionRecord(exec(fill), HASH));
    assert.ok(bytes(a) <= MAX_RECORD_BYTES);
    assert.ok((JSON.parse(a).fill as string).startsWith("refused: execution reverted"));
    assert.ok((JSON.parse(a).fill as string).endsWith("…"));
  });
});
