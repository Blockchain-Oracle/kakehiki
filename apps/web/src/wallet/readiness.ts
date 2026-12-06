/**
 * Is this account ready to call a round? The answer comes from what the mirror node says about it, in the graph's
 * order: on the right network, active, HBAR for fees, able to hold USDC, a spending limit for the vault. Each step not
 * done carries its condition (copy and fix) from the one availability graph, so the panel and the ticket say the same.
 * A read that failed is `readiness-unknown`, never a guess (D55).
 */
import {
  type Condition,
  condition,
  MIN_FEE_HBAR,
  NETWORK_NAMES,
  type Network,
  SPENDING_LIMIT,
} from "@kakehiki/core";
import { CONNECT } from "@/copy/web";
import { formatHbar, formatUsdc } from "@/format";
import { MIN_FEE_TINYBARS } from "./account-actions";
import type { ActiveAccount } from "./active-account";
import type { AccountSnapshot } from "./mirror";

export type ReadinessStepId = "active" | "fees" | "usdc" | "limit";

export interface ReadinessStep {
  id: ReadinessStepId;
  done: boolean;
  /** What it is now: "12.5 HBAR", "Up to 20 USDC". */
  detail: string | null;
  /** Why not and the fix, when it isn't done. */
  condition: Condition | null;
}

export interface Readiness {
  /** Something above the steps that stops everything (wrong network, HashPack without Hedera signing). */
  blocker: Condition | null;
  /** Shown, not blocking: an Ed25519 account signs its calls as Hedera transactions. */
  note: Condition | null;
  steps: ReadinessStep[];
  ready: boolean;
}

export function readiness(input: {
  account: ActiveAccount;
  network: Network;
  snapshot: AccountSnapshot | null | undefined;
  /** The vault's spending limit in USDC base units; undefined while it loads. */
  limit: bigint | undefined;
  /** The WalletConnect session approved Hedera accounts (HashPack can approve only its EVM side). */
  sessionHasHedera: boolean;
}): Readiness {
  const { account, network, snapshot, limit } = input;
  let blocker: Condition | null = null;
  if (account.walletNetwork !== network) {
    blocker = condition("wallet-wrong-network", network, {
      walletNetwork:
        account.walletNetwork === "other" ? CONNECT.anotherNetwork : NETWORK_NAMES[account.walletNetwork],
    });
  } else if (
    account.source === "walletconnect" &&
    account.wallet.id === "hashpack" &&
    !input.sessionHasHedera
  ) {
    blocker = condition("hashpack-reconnect", network);
  }
  const note = snapshot?.keyType === "ED25519" ? condition("ed25519-native", network) : null;

  // No account at the address yet (an EVM wallet before its first Hedera transaction): every step waits on it.
  const active = Boolean(snapshot && snapshot.keyType !== null);
  const steps: ReadinessStep[] = [
    {
      id: "active",
      done: active,
      detail: null,
      condition: active ? null : condition(snapshot ? "account-not-active" : "account-not-created", network),
    },
    {
      id: "fees",
      done: Boolean(snapshot && snapshot.tinybars >= MIN_FEE_TINYBARS),
      detail: snapshot ? `${formatHbar(snapshot.tinybars)} HBAR` : null,
      condition:
        snapshot && snapshot.tinybars >= MIN_FEE_TINYBARS
          ? null
          : condition("no-hbar-fees", network, { hbar: MIN_FEE_HBAR }),
    },
    {
      id: "usdc",
      done: Boolean(snapshot && snapshot.usdc !== null),
      detail: snapshot?.usdc != null ? `${formatUsdc(snapshot.usdc)} USDC` : null,
      condition: snapshot?.usdc != null ? null : condition("usdc-not-allowed", network),
    },
    {
      id: "limit",
      done: limit !== undefined && limit > BigInt(0),
      detail: limit !== undefined && limit > BigInt(0) ? `${formatUsdc(limit)} USDC` : null,
      condition:
        limit !== undefined && limit > BigInt(0)
          ? null
          : condition("spend-limit-short", network, { amount: `$${SPENDING_LIMIT.defaultUsd}` }),
    },
  ];
  return { blocker, note, steps, ready: !blocker && steps.every((s) => s.done) };
}

/** The mirror node didn't answer: say so with Retry, never guess. */
export function unknownReadiness(network: Network): Condition {
  return condition("readiness-unknown", network);
}
