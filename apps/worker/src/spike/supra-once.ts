import { NETWORKS, SUPRA_PAIRS } from "@kakehiki/core";
import { fetchSupraProof, observationToNumber } from "@kakehiki/hedera";

const pairs = Object.values(SUPRA_PAIRS);
for (const network of NETWORKS) {
  const started = Date.now();
  const proof = await fetchSupraProof(network, pairs);
  console.log(network, `${Date.now() - started} ms`, `${(proof.proofBytes.length - 2) / 2} bytes`);
  for (const o of proof.observations) {
    if (!pairs.includes(o.pair)) continue;
    console.log(
      " ",
      o.pair,
      observationToNumber(o),
      `decimals ${o.decimals}`,
      new Date(o.timestampMs).toISOString(),
      `age ${proof.receivedAtMs - o.timestampMs} ms`,
    );
  }
}
