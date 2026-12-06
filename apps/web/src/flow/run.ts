/**
 * The one flow every money action goes through (flows/00-shared-money-flow.md):
 *
 *   prepare → written down (`sending`) → wallet → sent (`accepted`) → done | failed | unknown
 *                         ├─► another one still open on this object → checking-last
 *                         └─► declined in the wallet → rejected · refused before consensus → failed, nothing charged
 *
 * The action is written down with its transaction ID (native) or call and nonce (EVM) before any wallet is asked, so
 * it can't be sent twice and a page that closes mid-send is settled by the worker. What became of it is read the same
 * way everywhere (`outcomeOf`): a mirror node that hasn't caught up leaves it `unknown`, never "send it again".
 */
import type { ActionActor, MoneyAction, Network } from "@kakehiki/core";
import { type Outcome, outcomeOf } from "@kakehiki/hedera/outcome";
import type { ActiveAccount } from "@/wallet/active-account";
import { declined } from "@/wallet/connect";
import { type Prepared, Refused, type Submitted } from "@/wallet/sign";
import { type ActivityView, patchActivity, startActivity } from "./activity-api";
import { announceActivity } from "./broadcast";

/** How long the page itself waits for Hedera's answer before it says "checking" and leaves it to the worker. */
const WAIT_MS = 30_000;
const POLL_MS = 1_500;

export type FlowPhase =
  | { phase: "preparing" }
  | { phase: "wallet" }
  | { phase: "accepted"; txId: string | null; since: number }
  | { phase: "done"; txId: string }
  | { phase: "failed"; code: string; charged: boolean; txId: string | null; message?: string }
  | { phase: "unknown"; txId: string | null }
  | { phase: "rejected" }
  | { phase: "checking-last"; activity: ActivityView };

export interface ActionSpec {
  action: MoneyAction;
  network: Network;
  account: ActiveAccount;
  token?: string;
  amount?: bigint;
  /** What the action is about, shown on its Activity row (a recipient, a limit). */
  to?: string;
  prepare: () => Promise<Prepared>;
}

function actorOf(account: ActiveAccount): ActionActor {
  return account.source === "test" ? "test_account" : "person";
}

/** Waits for Hedera's answer on the mirror node, up to the page's own wait. */
async function waitOutcome(
  network: Network,
  sent: Parameters<typeof outcomeOf>[1],
  until: number,
): Promise<Outcome> {
  for (;;) {
    const outcome = await outcomeOf(network, sent);
    if (outcome.state !== "unknown" || Date.now() > until) return outcome;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

function phaseOf(outcome: Outcome): FlowPhase {
  if (outcome.state === "done") return { phase: "done", txId: outcome.txId as string };
  if (outcome.state === "failed") {
    return { phase: "failed", code: outcome.result, charged: outcome.executed, txId: outcome.txId };
  }
  if (outcome.state === "expired") return { phase: "failed", code: "NOT_SENT", charged: false, txId: null };
  return { phase: "unknown", txId: outcome.txId };
}

/** Runs one action through the flow, telling `onPhase` each step; answers the phase it ended in. */
export async function runAction(spec: ActionSpec, onPhase: (phase: FlowPhase) => void): Promise<FlowPhase> {
  const { network, account } = spec;
  if (!account.accountId) throw new Error("No Hedera account to act for");
  onPhase({ phase: "preparing" });
  const prepared = await spec.prepare();

  const clientRef = crypto.randomUUID();
  let start: Awaited<ReturnType<typeof startActivity>>;
  try {
    start = await startActivity({
      clientRef,
      net: network,
      account: account.accountId,
      actor: actorOf(account),
      action: spec.action,
      token: spec.token,
      amount: spec.amount?.toString(),
      to: spec.to,
      ...(prepared.txId ? { txId: prepared.txId } : {}),
      ...(prepared.evm ? { evm: prepared.evm } : {}),
    });
  } catch (error) {
    prepared.discard();
    throw error;
  }
  if (start.condition === "checking-last") {
    prepared.discard();
    return { phase: "checking-last", activity: start.activity };
  }
  const tell = () => announceActivity(network, account.accountId as string);
  tell();

  onPhase({ phase: "wallet" });
  let submitted: Submitted | null = null;
  try {
    submitted = await prepared.submit();
  } catch (error) {
    if (error instanceof Refused) {
      await patchActivity(clientRef, { state: "refused", failure: error.status }).catch(() => null);
      tell();
      return { phase: "failed", code: error.status, charged: false, txId: null };
    }
    if (declined(error)) {
      await patchActivity(clientRef, { state: "rejected" }).catch(() => null);
      tell();
      return { phase: "rejected" };
    }
    // Anything else may have been sent (a dropped connection, a wallet that sent and then failed): the mirror says.
  }

  const sentAt = Date.now() / 1000;
  const txId = submitted?.txId ?? prepared.txId;
  await patchActivity(clientRef, {
    state: "accepted",
    sentAt,
    ...(txId?.startsWith("0x") ? { txId } : {}),
  }).catch(() => null);
  onPhase({ phase: "accepted", txId, since: Date.now() });

  let outcome: Outcome;
  if (submitted?.result) {
    outcome =
      submitted.result === "SUCCESS"
        ? { state: "done", result: "SUCCESS", txId: submitted.txId }
        : { state: "failed", result: submitted.result, executed: true, txId: submitted.txId };
  } else {
    outcome = await waitOutcome(
      network,
      { account: account.accountId, txId, sentAt, evm: prepared.evm },
      Date.now() + WAIT_MS,
    );
  }
  // The server reads the mirror itself before it writes the row: the page's word alone settles nothing.
  void patchActivity(clientRef, { check: true })
    .catch(() => null)
    .finally(tell);
  return phaseOf(outcome);
}
