/**
 * How the House's books class each transaction on its account: fees by kind, HBAR bought with its USDC, top-ups by
 * who funded them, HBAR it sent, and a paid query's payment to its node as a fee rather than HBAR sent to anyone.
 *   pnpm --filter @kakehiki/core test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EntityId } from "./ids";
import {
  type AgentTx,
  buildLedgerDay,
  type CostMap,
  callEnd,
  houseResult,
  type LedgerCallIn,
} from "./ledger";

const DAY = "2026-12-05";
const AT = Date.parse(`${DAY}T12:00:00.000Z`);
const ROUTER = "0.0.1414040" as EntityId;
const WHBAR = "0.0.15057" as EntityId;
const TOPIC = "0.0.11736078" as EntityId;
const OPERATOR = "0.0.6257546" as EntityId;
const STRANGER = "0.0.9999999" as EntityId;
const MAP: CostMap = {
  topic: TOPIC,
  priceGates: [],
  roundBooks: [],
  vaults: [],
  swaps: [ROUTER],
  tokens: [],
};

function tx(over: Partial<AgentTx>): AgentTx {
  return {
    id: `0.0.11736076-${AT / 1000}-${Math.random().toString().slice(2, 11)}`,
    atMs: AT,
    name: "CRYPTOTRANSFER",
    entityId: null,
    hbar: BigInt(0),
    fee: BigInt(0),
    usdc: BigInt(0),
    counterparty: null,
    ok: true,
    ...over,
  };
}

function books(txs: AgentTx[]) {
  return buildLedgerDay({
    day: DAY,
    nowMs: AT + 86_400_000,
    settleMs: 600_000,
    calls: [],
    ours: new Set(),
    ourIds: new Set([OPERATOR]),
    fees: [],
    txs,
    costMap: MAP,
    usdPerHbar: () => 0.05,
    thinking: { decisions: 0, withModel: 0, usd: 0, paymentTx: null },
  });
}

describe("House ledger", () => {
  it("counts an HCS record's fee under records and nothing else", () => {
    const day = books([
      tx({ name: "CONSENSUSSUBMITMESSAGE", entityId: TOPIC, hbar: BigInt(-80_000), fee: BigInt(80_000) }),
    ]);
    assert.deepEqual(
      day.costs.kinds.map((k) => [k.kind, k.count, k.tinybar]),
      [["records", 1, "80000"]],
    );
    assert.equal(day.sent.length, 0);
    assert.equal(day.topUps.length, 0);
  });

  it("splits a top-up by who funded it", () => {
    const day = books([
      tx({ hbar: BigInt(1_000_000_000), counterparty: OPERATOR }),
      tx({ hbar: BigInt(500_000_000), counterparty: STRANGER }),
    ]);
    assert.deepEqual(
      day.topUps.map((t) => [t.from, t.funding, t.tinybar]),
      [
        [OPERATOR, "ours", "1000000000"],
        [STRANGER, "outside", "500000000"],
      ],
    );
  });

  it("books a swap's HBAR in as bought and HBAR out to the pool as sent, each with its fee", () => {
    const day = books([
      tx({
        name: "ETHEREUMTRANSACTION",
        entityId: ROUTER,
        hbar: BigInt(400_000_000 - 90_000_000),
        fee: BigInt(90_000_000),
        counterparty: WHBAR,
      }),
      tx({
        name: "ETHEREUMTRANSACTION",
        entityId: ROUTER,
        hbar: BigInt(-1_086_841_798),
        fee: BigInt(41_148_400),
        counterparty: WHBAR,
      }),
    ]);
    const { rows, ...bought } = day.bought;
    assert.deepEqual(bought, { count: 1, tinybar: "400000000", usd: 0.2 });
    assert.deepEqual(
      rows.map((r) => r.tinybar),
      ["400000000"],
    );
    assert.deepEqual(
      day.sent.map((s) => [s.to, s.kind, s.tinybar]),
      [[WHBAR, "swaps", "1045693398"]],
    );
    assert.equal(day.costs.tinybar, String(90_000_000 + 41_148_400));
    assert.deepEqual(day.costTxs.map((t) => [t.kind, t.tinybar]).sort(), [
      ["swaps", "41148400"],
      ["swaps", "90000000"],
    ]);
  });

  it("counts a paid query's payment to its node as a fee, not HBAR sent", () => {
    // The transfer list: 224,934 to the fee account, 20 to node 0.0.4, -224,954 from the House.
    const day = books([tx({ hbar: BigInt(-224_954), fee: BigInt(224_934) })]);
    assert.equal(day.sent.length, 0);
    assert.deepEqual(
      day.costs.kinds.map((k) => [k.kind, k.count, k.tinybar]),
      [["transfers", 1, "224954"]],
    );
  });
});

describe("how a call ended", () => {
  const call = (over: Partial<LedgerCallIn>): LedgerCallIn => ({
    positionId: 1,
    owner: "0.0.9999999",
    agent: null,
    asset: "BTC",
    cadence: "5m",
    side: "up",
    startMs: AT,
    status: "open",
    stake: "1000000",
    payout: "1900000",
    proceeds: null,
    roundStatus: "settled",
    upWon: true,
    enteredTx: "0x01",
    finishedTx: null,
    finishedAtMs: AT,
    ...over,
  });

  it("keeps a sale made before the round was voided: the void refunds only open calls", () => {
    const sold = call({ status: "sold", proceeds: "900000", roundStatus: "voided", upWon: null });
    assert.equal(callEnd(sold), "sold");
    assert.equal(houseResult(sold, "sold"), BigInt(100_000));
  });

  it("refunds a call still open when its round is voided", () => {
    const open = call({ status: "refunded", roundStatus: "voided", upWon: null });
    assert.equal(callEnd(open), "refunded");
    assert.equal(houseResult(open, "refunded"), BigInt(0));
  });
});
