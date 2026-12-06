import type { SupraObservation, SupraProof } from "@kakehiki/hedera";
import type { Hex } from "viem";

/** Long enough for any request's fill window and any boundary's submission window (T + 9.5 min). */
const KEEP_MS = 60 * 60 * 1000;
const PRUNE_EVERY_MS = 60_000;

export interface Sighting {
  observation: SupraObservation;
  proofBytes: Hex;
}

/**
 * Every proof the poller read in the last hour, indexed per pair by the observation's own millisecond (Supra
 * stamps each pair separately, so one pair's first observation in a window can sit in a different proof from
 * another's). Answers the two questions the keeper and the archiver ask: the first observation in a boundary's
 * window [T, T + 5 s], and an observation in a request's fill window [t + 1 s, t + 3 s) (D36, D37).
 */
export class ProofStore {
  private readonly byPair = new Map<number, Sighting[]>();
  private prunedAt = 0;

  add(proof: SupraProof): void {
    for (const observation of proof.observations) {
      const list = this.byPair.get(observation.pair) ?? [];
      // Proofs arrive in time order; an observation already seen (Supra hadn't moved on) keeps its first proof.
      const last = list.at(-1);
      if (last && last.observation.timestampMs >= observation.timestampMs) continue;
      list.push({ observation, proofBytes: proof.proofBytes });
      this.byPair.set(observation.pair, list);
    }
    const now = Date.now();
    if (now - this.prunedAt > PRUNE_EVERY_MS) {
      this.prune(now - KEEP_MS);
      this.prunedAt = now;
    }
  }

  /** The earliest observation of `pair` with `fromMs ≤ timestamp < untilMs`. */
  first(pair: number, fromMs: number, untilMs: number): Sighting | null {
    const list = this.byPair.get(pair);
    if (!list) return null;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((list[mid]?.observation.timestampMs ?? 0) < fromMs) lo = mid + 1;
      else hi = mid;
    }
    const found = list[lo];
    return found && found.observation.timestampMs < untilMs ? found : null;
  }

  /** The newest observation of `pair`, for oracle age and the quoting band. */
  latest(pair: number): Sighting | null {
    return this.byPair.get(pair)?.at(-1) ?? null;
  }

  private prune(beforeMs: number): void {
    for (const [pair, list] of this.byPair) {
      const keepFrom = list.findIndex((s) => s.observation.timestampMs >= beforeMs);
      if (keepFrom > 0) this.byPair.set(pair, list.slice(keepFrom));
      else if (keepFrom === -1) this.byPair.delete(pair);
    }
  }
}
