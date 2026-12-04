import { type Network, SUPRA_PAIRS } from "@kakehiki/core";
import { fetchSupraProof, type SupraProof } from "@kakehiki/hedera";

const PAIRS = Object.values(SUPRA_PAIRS);
const TICK_MS = 1_000;

export interface PollerHandlers {
  onProof(proof: SupraProof): void | Promise<void>;
  onError(network: Network, error: unknown): void;
}

/**
 * Reads one Supra proof per second for BTC, ETH and HBAR on a network. A request still in flight
 * when the next second starts is not doubled up: that second is skipped and counted.
 */
export function startPricePoller(network: Network, handlers: PollerHandlers): () => void {
  let inFlight = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const tick = async () => {
    if (stopped) return;
    scheduleNext();
    if (inFlight) return;
    inFlight = true;
    try {
      await handlers.onProof(await fetchSupraProof(network, PAIRS));
    } catch (error) {
      handlers.onError(network, error);
    } finally {
      inFlight = false;
    }
  };

  // Align ticks to the start of each wall-clock second.
  const scheduleNext = () => {
    timer = setTimeout(tick, TICK_MS - (Date.now() % TICK_MS));
  };

  scheduleNext();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
