/**
 * The reconcile rule: a missing transaction counts as never sent only once the mirror is past its valid window.
 *   pnpm --filter @kakehiki/core test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_VALID_DURATION_S, RECONCILE_MARGIN_S, reconcile, validStartOf } from "./reconcile";

const START = 1_733_400_000;
const END = START + MAX_VALID_DURATION_S + RECONCILE_MARGIN_S;

describe("reconcile", () => {
  it("reads the valid start from a native transaction ID, and nothing from a hash", () => {
    assert.equal(validStartOf(`0.0.11737744@${START}.500000000`), START + 0.5);
    assert.equal(validStartOf("0xecee7c52"), null);
    assert.equal(validStartOf("0.0.1-1733400000-0"), null);
  });

  it("takes the mirror's result when it has one", () => {
    assert.deepEqual(reconcile({ result: "SUCCESS", validStart: START, mirrorLatest: START }), {
      state: "done",
      result: "SUCCESS",
    });
    assert.deepEqual(
      reconcile({ result: "INSUFFICIENT_PAYER_BALANCE", validStart: START, mirrorLatest: null }),
      {
        state: "failed",
        result: "INSUFFICIENT_PAYER_BALANCE",
        executed: true,
      },
    );
  });

  it("never calls a missing transaction unsent while the mirror lags inside its window", () => {
    for (const mirrorLatest of [null, START - 30, START + 60, END]) {
      assert.deepEqual(reconcile({ result: null, validStart: START, mirrorLatest }), {
        state: "unknown",
        until: END,
      });
    }
  });

  it("calls it never sent once the mirror is past the window", () => {
    assert.deepEqual(reconcile({ result: null, validStart: START, mirrorLatest: END + 1 }), {
      state: "failed",
      result: "NOT_EXECUTED",
      executed: false,
    });
  });
});
