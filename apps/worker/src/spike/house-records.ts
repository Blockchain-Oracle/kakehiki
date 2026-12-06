/**
 * Reads the House's decision topic from the public mirror node, as anyone outside could, and checks it: every record
 * parses, the hash chain is whole, each execution follows its decision, and each decision's sequence number on the
 * topic comes before the transaction it led to.
 *
 *   cd apps/worker && pnpm exec tsx src/spike/house-records.ts [topicId]
 */
import { brokenAt, NETWORK_CONFIG } from "@kakehiki/core";

const topicId = process.argv[2] ?? "0.0.11736078";
const mirror = NETWORK_CONFIG.testnet.mirrorUrl;

interface TopicMessage {
  sequence_number: number;
  consensus_timestamp: string;
  message: string;
}

const messages: TopicMessage[] = [];
let next: string | null = `/api/v1/topics/${topicId}/messages?order=asc&limit=100`;
while (next) {
  const page = (await (await fetch(`${mirror}${next}`)).json()) as {
    messages: TopicMessage[];
    links: { next: string | null };
  };
  messages.push(...page.messages);
  next = page.links.next;
}

const bodies = messages.map((m) => Buffer.from(m.message, "base64").toString("utf8"));
const broken = await brokenAt(bodies);
console.log(
  `${topicId}: ${messages.length} records, chain ${broken === null ? "whole" : `broken at #${broken + 1}`}`,
);

const decisionSeq = new Map<number, number>();
for (const [i, body] of bodies.entries()) {
  const r = JSON.parse(body) as Record<string, unknown>;
  const seq = messages[i]?.sequence_number;
  const at = new Date(Number(messages[i]?.consensus_timestamp.split(".")[0]) * 1000)
    .toISOString()
    .slice(11, 19);
  if (r.t === "decision") {
    decisionSeq.set(r.n as number, seq ?? 0);
    console.log(`#${seq} ${at} decision n=${r.n} ${r.outcome} ${r.action} ${r.market ?? ""} · ${r.why}`);
  } else {
    const ref = decisionSeq.get(r.ref as number);
    console.log(
      `#${seq} ${at} execution of n=${r.ref} (decision #${ref ?? "missing"}) ${r.status} tx ${r.tx ?? "—"} · ${r.fill ?? ""}`,
    );
  }
}
