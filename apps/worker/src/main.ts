import { ASSETS, NETWORKS, SUPRA_PAIRS } from "@kakehiki/core";
import { observationToNumber } from "@kakehiki/hedera";
import { startPricePoller } from "./prices/poller";

const LOG_EVERY_MS = 10_000;
const lastLogged = new Map<string, number>();

const stops = NETWORKS.map((network) =>
  startPricePoller(network, {
    onProof(proof) {
      const now = Date.now();
      if (now - (lastLogged.get(network) ?? 0) < LOG_EVERY_MS) return;
      lastLogged.set(network, now);
      const line = ASSETS.map((asset) => {
        const o = proof.observations.find((x) => x.pair === SUPRA_PAIRS[asset]);
        return o
          ? `${asset} ${observationToNumber(o)} (${proof.receivedAtMs - o.timestampMs} ms old)`
          : `${asset} missing`;
      }).join(" · ");
      console.log(`[prices:${network}] ${line}`);
    },
    onError(network, error) {
      console.error(`[prices:${network}]`, error instanceof Error ? error.message : error);
    },
  }),
);

const shutdown = () => {
  for (const stop of stops) stop();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
console.log("[worker] started");
