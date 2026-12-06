/**
 * What became of a money action that was sent, read from the mirror node. One reading for the page that sent it, the
 * web server that records it and the worker's reconciler, so all three agree (flows/00-shared-money-flow.md).
 *
 * - A native transaction: its result by ID; when there is none, core's `reconcile` says whether the mirror has caught
 *   up past the transaction's valid window (never sent) or not yet (`unknown`: nothing may send it again).
 * - An EVM transaction with its hash: the contract result by hash, the window bounded by when the wallet answered.
 * - An EVM call the wallet never answered (the tab closed while it was open): found by its target and calldata among
 *   the account's EVM transactions since it was asked. A wallet chooses its own nonce and may send long after, so with
 *   no match the action stays `unknown` for `UNANSWERED_EVM_S`, then reads `expired`: nothing was sent.
 *
 * A failed mirror read is never "not found": it answers `unknown`.
 */
import {
  type EntityId,
  entityIdToEvmAddress,
  MAX_VALID_DURATION_S,
  type Network,
  RECONCILE_MARGIN_S,
  type Reconciled,
  reconcile,
  validStartOf,
} from "@kakehiki/core";
import type { Hex } from "viem";
import {
  accountByEvmAddress,
  type ContractResult,
  contractResult,
  contractResultsFrom,
  mirrorLatest,
  transactionResult,
} from "./mirror";

/** How long a wallet that never answered may still send the call, in seconds; after this it counts as never sent. */
export const UNANSWERED_EVM_S = 600;

/** An EVM call as it was put to the wallet: enough to find it again without its hash. */
export interface EvmCall {
  from: Hex;
  to: Hex;
  data: Hex;
  /** Weibars, as a decimal string. */
  value: string;
  /** The nonce the account was at when asked (the wallet may use another). */
  nonce: number;
}

export interface SentAction {
  /** The account that pays and signs (`0.0.x`). */
  account: EntityId;
  /** The native transaction ID or the EVM hash; null while an EVM wallet hasn't answered. */
  txId: string | null;
  /** Unix seconds: when the wallet answered with the hash (EVM), or when the action was written down. */
  sentAt: number;
  evm: EvmCall | null;
}

export type Outcome = (Reconciled | { state: "expired" }) & { txId: string | null };

/** Whether the mirror's sender is this account: its long-zero address, or the account that holds the alias. */
async function sentBy(network: Network, found: ContractResult, account: EntityId): Promise<boolean> {
  const from = found.from.toLowerCase();
  if (from === entityIdToEvmAddress(account).toLowerCase()) return true;
  return (await accountByEvmAddress(network, from as Hex)) === account;
}

/** The verdict on an EVM transaction the mirror has, checked against the account the action claims. */
async function evmVerdict(
  network: Network,
  sent: SentAction,
  found: ContractResult,
  latest: number | null,
): Promise<Outcome> {
  if (!(await sentBy(network, found, sent.account))) {
    return { state: "failed", result: "NOT_THIS_ACCOUNT", executed: true, txId: found.hash };
  }
  return {
    ...reconcile({ result: found.result, validStart: sent.sentAt, mirrorLatest: latest }),
    txId: found.hash,
  };
}

export async function outcomeOf(network: Network, sent: SentAction): Promise<Outcome> {
  const unknown = (until: number): Outcome => ({ state: "unknown", until, txId: sent.txId });
  try {
    const latest = await mirrorLatest(network);
    if (sent.txId && !sent.txId.startsWith("0x")) {
      // The payer is part of a native transaction's ID: it must be the account the action claims.
      if (!sent.txId.startsWith(`${sent.account}@`)) {
        return { state: "failed", result: "NOT_THIS_ACCOUNT", executed: true, txId: sent.txId };
      }
      const validStart = validStartOf(sent.txId) ?? sent.sentAt;
      const result = await transactionResult(network, sent.txId);
      return { ...reconcile({ result, validStart, mirrorLatest: latest }), txId: sent.txId };
    }
    if (sent.txId) {
      const found = await contractResult(network, sent.txId as Hex);
      if (found) return evmVerdict(network, sent, found, latest);
      return {
        ...reconcile({ result: null, validStart: sent.sentAt, mirrorLatest: latest }),
        txId: sent.txId,
      };
    }
    const until = sent.sentAt + UNANSWERED_EVM_S;
    if (!sent.evm) return unknown(until);
    const call = sent.evm;
    const sentSince = await contractResultsFrom(network, call.from, sent.sentAt - 5);
    const match = sentSince.find(
      (r) =>
        r.to?.toLowerCase() === call.to.toLowerCase() &&
        r.function_parameters.toLowerCase() === call.data.toLowerCase(),
    );
    if (match) return evmVerdict(network, { ...sent, sentAt: Number(match.timestamp) }, match, latest);
    if (latest !== null && latest > until) return { state: "expired", txId: null };
    return unknown(until);
  } catch {
    // The mirror didn't answer: that proves nothing either way.
    return unknown(sent.sentAt + MAX_VALID_DURATION_S + RECONCILE_MARGIN_S);
  }
}

/** How an outcome is written on its Activity row: the state, the transaction it found, and the reason it failed. */
export function settlement(outcome: Outcome): {
  state: "done" | "failed" | "unknown" | "expired";
  txId: string | null;
  failure: string | null;
} {
  if (outcome.state === "done") return { state: "done", txId: outcome.txId, failure: null };
  if (outcome.state === "failed") return { state: "failed", txId: outcome.txId, failure: outcome.result };
  if (outcome.state === "expired") return { state: "expired", txId: null, failure: "NOT_SENT" };
  return { state: "unknown", txId: outcome.txId, failure: null };
}
