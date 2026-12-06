import { canonicalJson, type Network, sha256 } from "@kakehiki/core";
import { DECISION } from "@/copy/agents";
import { type Check, mirror, topicMessage } from "@/markets/verify-round";
import type { AgentView, DecisionDetail } from "./api";

interface TopicMessageMeta {
  consensus_timestamp: string;
}

/** A Hedera transaction id (`0.0.5@1765000000.123456789`) as the mirror node's path takes it. */
const mirrorTxId = (id: string) => id.replace("@", "-").replace(/\.(\d+)$/, "-$1");

const seconds = (ts: string) => Number(ts);

/**
 * When the transaction an execution record names reached consensus: a Hedera id, an EVM hash, or (a scheduled
 * transaction, which runs when its last signature lands) its consensus timestamp, looked up the same way.
 */
async function txConsensus(net: Network, tx: string): Promise<string> {
  if (tx.startsWith("0x")) {
    const result = await mirror<{ timestamp: string }>(net, `/contracts/results/${tx}`);
    return result.timestamp;
  }
  const answer = await mirror<{ transactions: { consensus_timestamp: string }[] }>(
    net,
    /^\d+\.\d{1,9}$/.test(tx) ? `/transactions?timestamp=${tx}` : `/transactions/${mirrorTxId(tx)}`,
  );
  const first = answer.transactions[0];
  if (!first) throw new Error("not on the mirror node yet");
  return first.consensus_timestamp;
}

/**
 * Rebuilds a decision's proof in the browser from the mirror node, trusting Kakehiki's server only for the pointers
 * (A4): the record on the topic hashes to the hash shown; its `prev` is the hash of the message before it; the inputs
 * shown hash to its `inputs`; it reached consensus before its transaction; and its execution record names that
 * transaction.
 */
export async function verifyDecision(agent: AgentView, d: DecisionDetail): Promise<Check[]> {
  const net = agent.net;
  const topic = agent.decisionTopicId;
  const checks: Check[] = [];
  if (!topic || d.decisionSeq === null) {
    return [{ label: DECISION.checksList.record, ok: false, detail: "not on Hedera yet" }];
  }
  const text = await topicMessage(net, topic, d.decisionSeq);
  const hash = await sha256(text);
  checks.push({
    label: DECISION.checksList.record,
    ok: hash === d.recordHash,
    detail:
      hash === d.recordHash ? null : `Hedera ${hash.slice(0, 14)}… · shown ${d.recordHash.slice(0, 14)}…`,
  });
  const record = JSON.parse(text) as { prev: string | null; inputs: string; n: number };

  const prevHash = d.decisionSeq > 1 ? await sha256(await topicMessage(net, topic, d.decisionSeq - 1)) : null;
  checks.push({
    label: DECISION.checksList.chain,
    ok: record.prev === prevHash,
    detail:
      record.prev === prevHash
        ? null
        : `prev ${String(record.prev).slice(0, 14)}… · before it ${String(prevHash).slice(0, 14)}…`,
  });

  const inputsHash = await sha256(canonicalJson(d.inputs));
  checks.push({
    label: DECISION.checksList.inputs,
    ok: inputsHash === record.inputs,
    detail:
      inputsHash === record.inputs
        ? null
        : `shown ${inputsHash.slice(0, 14)}… · record ${record.inputs.slice(0, 14)}…`,
  });

  if (d.executionSeq !== null) {
    const execution = JSON.parse(await topicMessage(net, topic, d.executionSeq)) as {
      ref: number;
      tx: string | null;
    };
    const named = execution.ref === d.n && (execution.tx ?? null) === (d.executionTxId ?? null);
    checks.push({
      label: DECISION.checksList.tx,
      ok: named,
      detail: named ? null : `execution names ${execution.tx ?? "nothing"} for #${execution.ref}`,
    });
    if (execution.tx) {
      const [decided, sent] = await Promise.all([
        mirror<TopicMessageMeta>(net, `/topics/${topic}/messages/${d.decisionSeq}`),
        txConsensus(net, execution.tx),
      ]);
      const before = seconds(decided.consensus_timestamp) < seconds(sent);
      checks.push({
        label: DECISION.checksList.before,
        ok: before,
        detail: before
          ? `${(seconds(sent) - seconds(decided.consensus_timestamp)).toFixed(1)} s before`
          : `record ${decided.consensus_timestamp} · transaction ${sent}`,
      });
    }
  }
  return checks;
}
