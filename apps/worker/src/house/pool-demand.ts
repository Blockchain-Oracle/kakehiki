import type { Network } from "@kakehiki/core";

/**
 * When a job last needed our testnet pool back at the oracle to swap (ms since epoch), per network. Smart DCA and the
 * order keeper mark it when the pool's gap to Chainlink refuses their swap; the House then trades the pool back
 * whatever the trade is worth (`HOUSE_RULES.pool.jobsGuardBps`). Jobs and the House run in the same worker.
 */
const wanted = new Map<Network, number>();

export function wantPool(network: Network): void {
  wanted.set(network, Date.now());
}

export function poolWanted(network: Network, withinMs: number): boolean {
  return Date.now() - (wanted.get(network) ?? 0) <= withinMs;
}
