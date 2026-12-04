import type { Network } from "@kakehiki/core";
import type { SupraProof } from "@kakehiki/hedera";
import type { HealthState } from "../health";
import { startPricePoller } from "./poller";
import type { ProofStore } from "./proof-store";

const LOG_EVERY_MS = 30_000;

/**
 * One network's Supra feed: every proof goes into the process's own ProofStore (the keeper and the archiver
 * each read their own, so the archiver's record never depends on the keeper's), then to `onProof`. The newest
 * oracle second and the last error show on /health.
 */
export function startPriceFeed(
  network: Network,
  store: ProofStore,
  health: HealthState,
  onProof?: (proof: SupraProof) => Promise<unknown>,
): () => void {
  let loggedAt = 0;
  let proofs = 0;
  return startPricePoller(network, {
    async onProof(proof) {
      store.add(proof);
      proofs++;
      if (proof.observations.length > 0) {
        health.lastObservedMs[network] = Math.max(...proof.observations.map((o) => o.timestampMs));
      }
      await onProof?.(proof);

      const now = Date.now();
      if (now - loggedAt < LOG_EVERY_MS) return;
      loggedAt = now;
      const line = proof.observations
        .map(
          (o) =>
            `${o.pair}=${Number(o.price) / 10 ** o.decimals} (${proof.receivedAtMs - o.timestampMs} ms old)`,
        )
        .join(" · ");
      console.log(`[prices:${network}] ${line} · ${proofs} proofs since last line`);
      proofs = 0;
    },
    onError(_network, error) {
      const message = error instanceof Error ? error.message : String(error);
      health.lastError[network] = { atMs: Date.now(), message };
      console.error(`[prices:${network}]`, message);
    },
  });
}
