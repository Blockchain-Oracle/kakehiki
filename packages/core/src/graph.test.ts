/**
 * The availability graph's conditions: every one renders on both networks, nothing is left unfilled, and the fixes
 * parse into something a screen can act on.
 *   pnpm --filter @kakehiki/core test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CONDITIONS, type ConditionId, condition, DEPLOYMENTS, marketLive, NETWORKS } from "./index";

/** A value for each of a template's own placeholders, so the test needs no list of them. */
function sampleVars(id: ConditionId): Record<string, string> {
  const spec: { copy: string; fix?: string | null; fixCopy?: string | null } = CONDITIONS[id];
  const names = [spec.copy, spec.fix ?? "", spec.fixCopy ?? ""].flatMap((s) =>
    [...s.matchAll(/\{([^{}:]+)\}/g)].map((m) => m[1] ?? ""),
  );
  return Object.fromEntries(names.map((n) => [n, `<${n}>`]));
}

describe("availability graph", () => {
  const ids = Object.keys(CONDITIONS) as ConditionId[];

  it("renders every condition on both networks with nothing left in braces", () => {
    assert.ok(ids.length >= 70, `${ids.length} conditions`);
    for (const network of NETWORKS) {
      for (const id of ids) {
        // biome-ignore lint/suspicious/noExplicitAny: each id's own vars, built from its template
        const c = (condition as any)(id, network, sampleVars(id));
        for (const text of [c.copy, c.fixCopy ?? ""]) {
          assert.doesNotMatch(text, /[{}]/, `${id} on ${network}: ${text}`);
        }
        if (c.fix?.kind === "place") assert.match(c.fix.href, /^(\/|<hashscan>)/, id);
      }
    }
  });

  it("picks each network's own words, and names the network itself", () => {
    assert.equal(condition("no-hbar-fees", "testnet", { hbar: "0.4" }).fixCopy, "Get test HBAR");
    assert.equal(condition("no-hbar-fees", "mainnet", { hbar: "0.4" }).fixCopy, "Add HBAR");
    assert.equal(
      condition("over-per-trade", "mainnet", { cap: "$1.00" }).copy,
      "The most per trade is $1.00 on Mainnet",
    );
  });

  it("turns fixes into a page, a step with its argument, or connecting", () => {
    assert.deepEqual(condition("network-not-live", "mainnet").fix, {
      kind: "step",
      step: "switch-network",
      arg: "testnet",
    });
    assert.deepEqual(
      condition("round-live-closed", "testnet", {
        mmss: "2:10",
        asset: "btc",
        cadence: "5m",
        nextTime: "14:05",
      }).fix,
      {
        kind: "place",
        href: "/markets/btc/5m?round=next",
      },
    );
    assert.deepEqual(condition("no-account", "testnet").fix, { kind: "connect" });
    assert.equal(condition("oracle-stale", "testnet", { age: 12 }).fix, null);
  });

  it("refuses at compile time when a value is missing", () => {
    // @ts-expect-error `amount` is required by spend-limit-short's copy
    assert.throws(() => condition("spend-limit-short", "testnet"), /Missing \{amount\}/);
  });

  it("opens a network's markets exactly when it has a deployed market", () => {
    for (const network of NETWORKS) {
      assert.equal(marketLive(network), DEPLOYMENTS[network].current !== null, network);
    }
  });
});
