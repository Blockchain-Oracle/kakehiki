/**
 * Voice: what someone said, read into a fact, a card, an action or a question; and the readback guard that catches a
 * spoken number differing from the facts sent (acceptance/S07.md rows 5, 8, 9).
 *   pnpm --filter @kakehiki/core test
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { digitsFor, dollarsIn, hbarIn, numbersIn, parseUtterance, readbackMismatch } from "./voice";

const NAMES = ["Kumo", "Sora", "House"];

describe("spoken amounts", () => {
  it("reads spelled-out dollars", () => {
    assert.equal(dollarsIn("Repay three dollars"), 3);
    assert.equal(dollarsIn("Call BTC up for a dollar"), 1);
    assert.equal(dollarsIn("twenty five bucks"), 25);
    assert.equal(dollarsIn("twenty-five dollars"), 25);
    assert.equal(dollarsIn("put $3.50 on it"), 3.5);
    assert.equal(dollarsIn("fifty cents"), 0.5);
    assert.equal(dollarsIn("half a dollar"), 0.5);
    assert.equal(dollarsIn("a hundred dollars"), 100);
    assert.equal(dollarsIn("what's BTC doing"), null);
    assert.equal(hbarIn("top up with ten HBAR"), 10);
  });

  it("leaves articles alone", () => {
    assert.equal(digitsFor("a round"), "a round");
    assert.equal(digitsFor("seventeen and eighty"), "17 and 80");
  });
});

describe("intents", () => {
  const read = (said: string) => parseUtterance(said, NAMES);

  it("answers how the product works from its own words, never the person's own things", () => {
    assert.deepEqual(read("What is a fifteen minute round?"), {
      type: "fact",
      fact: { kind: "explain", topic: "round", cadence: "15m" },
    });
    assert.deepEqual(read("How does the guardian work?"), {
      type: "fact",
      fact: { kind: "explain", topic: "guardian", cadence: null },
    });
    assert.equal((read("What's a treasury?") as { fact?: { topic?: string } }).fact?.topic, "treasury");
    assert.equal((read("What is the vault?") as { fact?: { topic?: string } }).fact?.topic, "house");
    // The person's own, a named agent, what something did, and how to do something: not explanations.
    assert.deepEqual(read("How is my guardian doing?"), { type: "fact", fact: { kind: "guardian" } });
    assert.deepEqual(read("What is BTC doing?"), { type: "fact", fact: { kind: "price", asset: "BTC" } });
    assert.equal(read("What does Kumo do?").type, "ask");
    assert.equal(read("How do I make an agent?").type, "ask");
    assert.equal(read("Explain why the round voided").type, "ask");
  });

  it("explains the House even though the House's agent shares its name", () => {
    const withHouse = (said: string) => parseUtterance(said, ["Kumo", "The House"]);
    assert.deepEqual(withHouse("What is the House?"), {
      type: "fact",
      fact: { kind: "explain", topic: "house", cadence: null },
    });
    assert.equal(
      (withHouse("What does the House do?") as { fact?: { topic?: string } }).fact?.topic,
      "house",
    );
    // What it's doing is the House agent's own status, not what the House is.
    assert.notEqual(
      (withHouse("What is the House doing?") as { fact?: { kind?: string } }).fact?.kind,
      "explain",
    );
  });

  it("turns writes into cards, never facts", () => {
    assert.deepEqual(read("Repay three dollars"), {
      type: "write",
      write: { kind: "repay", usd: 3, all: false },
    });
    assert.deepEqual(read("Call BTC up for a dollar"), {
      type: "write",
      write: { kind: "call", asset: "BTC", side: "up", usd: 1, cadence: null },
    });
    assert.deepEqual(read("Bet ETH goes down two dollars on the fifteen minute round"), {
      type: "write",
      write: { kind: "call", asset: "ETH", side: "down", usd: 2, cadence: "15m" },
    });
    assert.deepEqual(read("Switch to mainnet"), { type: "write", write: { kind: "mainnet" } });
    assert.deepEqual(read("Delete Sora"), { type: "write", write: { kind: "delete", agent: "Sora" } });
    assert.deepEqual(read("Set Kumo's budget to twenty dollars"), {
      type: "write",
      write: { kind: "budget", agent: "Kumo", usd: 20 },
    });
    assert.deepEqual(read("Let Kumo act on its own"), {
      type: "write",
      write: { kind: "autonomy", agent: "Kumo", autonomy: "auto" },
    });
    assert.deepEqual(read("Approve the treasury proposal"), {
      type: "write",
      write: { kind: "treasury-sign" },
    });
    assert.deepEqual(read("Approve Kumo's call"), {
      type: "write",
      write: { kind: "approve-ask", agent: "Kumo" },
    });
    assert.deepEqual(read("Decline it"), { type: "act", act: { kind: "decline-ask", agent: null } });
    assert.deepEqual(read("Top up my loan with ten HBAR"), {
      type: "write",
      write: { kind: "top-up", hbar: 10 },
    });
  });

  it("runs what moves no money", () => {
    assert.deepEqual(read("Pause Kumo"), { type: "act", act: { kind: "pause", agent: "Kumo" } });
    assert.deepEqual(read("Switch back to testnet"), { type: "act", act: { kind: "testnet" } });
    assert.deepEqual(read("Remember that I never trade on weekends"), {
      type: "act",
      act: { kind: "teach", agent: null, text: "I never trade on weekends" },
    });
  });

  it("answers facts without a model", () => {
    assert.deepEqual(read("What's BTC doing?"), { type: "fact", fact: { kind: "price", asset: "BTC" } });
    assert.deepEqual(read("Is HBAR going up?"), { type: "fact", fact: { kind: "price", asset: "HBAR" } });
    assert.deepEqual(read("How's my guardian?"), { type: "fact", fact: { kind: "guardian" } });
    assert.deepEqual(read("What's my balance"), { type: "fact", fact: { kind: "balance" } });
    assert.deepEqual(read("How's Kumo doing?"), {
      type: "fact",
      fact: { kind: "agent-status", agent: "Kumo" },
    });
    assert.deepEqual(read("What did Sora do last?"), {
      type: "fact",
      fact: { kind: "agent-last", agent: "Sora" },
    });
  });

  it("sends judgment to the agent's brain", () => {
    assert.deepEqual(read("Why did Kumo skip today?"), { type: "ask", agent: "Kumo" });
    assert.deepEqual(read("Should I be worried?"), { type: "ask", agent: null });
  });

  it("never acts on a don't or a how-to", () => {
    assert.deepEqual(read("Do not pause Kumo"), { type: "ask", agent: "Kumo" });
    assert.deepEqual(read("How do I pause Kumo?"), { type: "ask", agent: "Kumo" });
    assert.deepEqual(read("Don't repay anything"), { type: "ask", agent: null });
    assert.deepEqual(read("What happens if I switch to mainnet?"), { type: "ask", agent: null });
    assert.deepEqual(read("Resume Kumo"), { type: "write", write: { kind: "resume", agent: "Kumo" } });
  });
});

describe("readback guard", () => {
  it("catches a spoken figure that differs from the fact", () => {
    assert.deepEqual(
      readbackMismatch("Bitcoin is at $96,100 right now", "BTC is $97,234.56 on the Supra oracle."),
      {
        said: 96100,
        fact: 97234.56,
      },
    );
    assert.deepEqual(
      readbackMismatch("Health is 1.5 and you owe 44 cents", "Your loan's health is 1.60: you owe $0.44"),
      { said: 1.5, fact: 1.6 },
    );
    // A different order of magnitude in the same unit is still a slip.
    assert.deepEqual(readbackMismatch("you owe $31", "you owe $3.00"), { said: 31, fact: 3 });
  });

  it("lets rounding, counts and other figures through", () => {
    const btc = "BTC is $97,234.56 on the Supra oracle.";
    assert.equal(readbackMismatch("about 97,200 dollars", btc), null);
    assert.equal(readbackMismatch("ninety-seven thousand two hundred", btc), null);
    assert.equal(readbackMismatch("in the 5 minute round it's $97,235", btc), null);
    assert.equal(
      readbackMismatch("health 1.60, you owe $0.44", "Your loan's health is 1.60: you owe $0.44"),
      null,
    );
    assert.equal(readbackMismatch("it ends in 5 minutes", "1 open call: BTC up for $3.00"), null);
    assert.deepEqual(numbersIn("97 thousand dollars"), [{ value: 97000, unit: "usd" }]);
  });
});
