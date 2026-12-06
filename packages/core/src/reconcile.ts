/**
 * What a transaction's absence from the mirror node proves, and what it doesn't (flows/00-shared-money-flow.md,
 * `unknown`). A Hedera transaction can reach consensus only inside its valid window: from its valid start for at most
 * the network's maximum valid duration. So "not found" proves it never ran only once the mirror node has caught up
 * past the end of that window. Before then a lagging mirror says nothing: the outcome is `unknown`, and nothing may
 * send it again (a resend could pay twice).
 *
 * The valid start is in a native transaction's ID (`0.0.x@seconds.nanos`). An EVM transaction's hash doesn't carry
 * it: the relay wraps it with its own valid start, which is never later than the moment the wallet handed back the
 * hash, so that moment bounds the window from above.
 */

/** Hedera's maximum valid duration, in seconds: no transaction reaches consensus later than this after its start. */
export const MAX_VALID_DURATION_S = 180;
/** Slack past the window before a missing transaction counts as never sent (clock skew between us and the mirror). */
export const RECONCILE_MARGIN_S = 15;

export type Reconciled =
  /** Reached consensus and succeeded. */
  | { state: "done"; result: "SUCCESS" }
  /** Reached consensus and failed: the fee was charged, the effect didn't happen. Trying again is a new send. */
  | { state: "failed"; result: string; executed: true }
  /** Never reached consensus, proven by a mirror past the window: nothing was charged, sending again is safe. */
  | { state: "failed"; result: "NOT_EXECUTED"; executed: false }
  /** Not found, and the mirror hasn't caught up past the window: never resend while this holds. */
  | { state: "unknown"; until: number };

/** A native transaction ID's valid start in seconds (`0.0.123@1733400000.123456789`); null for anything else. */
export function validStartOf(transactionId: string): number | null {
  const match = /^\d+\.\d+\.\d+@(\d+)\.(\d+)$/.exec(transactionId);
  if (!match) return null;
  return Number(match[1]) + Number(`0.${match[2]}`);
}

/**
 * The verdict for one transaction. `result` is the mirror's result code, or null when the mirror has no record;
 * `validStart` is the transaction's valid start (or, for an EVM hash, when the wallet returned it), in Unix seconds;
 * `mirrorLatest` is the newest consensus time the mirror node has (Unix seconds), null when it couldn't be read.
 */
export function reconcile(input: {
  result: string | null;
  validStart: number;
  mirrorLatest: number | null;
}): Reconciled {
  if (input.result === "SUCCESS") return { state: "done", result: "SUCCESS" };
  if (input.result) return { state: "failed", result: input.result, executed: true };
  const until = input.validStart + MAX_VALID_DURATION_S + RECONCILE_MARGIN_S;
  if (input.mirrorLatest !== null && input.mirrorLatest > until) {
    return { state: "failed", result: "NOT_EXECUTED", executed: false };
  }
  return { state: "unknown", until };
}
