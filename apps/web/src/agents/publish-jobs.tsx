"use client";

import { SMART_DCA, USDC_DECIMALS } from "@kakehiki/core";
import { PUBLISHING } from "@/copy/agents";
import { JOB_PUBLISH } from "@/copy/jobs";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { Button } from "@/kit/button";
import { setSpendingLimit } from "@/wallet/account-actions";
import { useConnections } from "@/wallet/active-account";
import { signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import type { AgentView, Budget } from "./api";
import { dcaDepositTinybars, firstDue, prepareDepositHbar, prepareGrant, prepareOpenDca } from "./jobs-sign";

const UNIT = 10 ** USDC_DECIMALS;
const TINYBARS = 1e8;

/** What a Smart DCA or Order manager agent still needs its owner to sign before it can act. */
export interface JobNeeds {
  /** USDC its contract may draw on: the plan's budget, or the buy orders' budget (0 when it keeps no buys). */
  allowanceUsd: number;
  /** HBAR still to leave on the order vault for its sells (0 when it keeps none, or it's there). */
  hbarShort: number;
  sells: boolean;
}

export function isJobAgent(agent: Pick<AgentView, "kind">): boolean {
  return agent.kind === "smart_dca" || agent.kind === "order_manager";
}

export function jobNeeds(agent: AgentView, budget: Budget | null): JobNeeds | null {
  const budgetUsd = agent.limits?.budgetUsd ?? 0;
  if (agent.kind === "smart_dca") return { allowanceUsd: budgetUsd, hbarShort: 0, sells: false };
  if (agent.kind !== "order_manager") return null;
  const orders = agent.orders;
  const buys = orders?.sides.includes("buy") ?? true;
  const sells = (orders?.sides.includes("sell") ?? false) && (orders?.hbarForSells ?? 0) > 0;
  const credit = budget?.job?.kind === "order_manager" ? budget.job.creditHbar : 0;
  return {
    allowanceUsd: buys ? budgetUsd : 0,
    hbarShort: sells ? Math.max(0, (orders?.hbarForSells ?? 0) - credit) : 0,
    sells,
  };
}

export function jobLabels(agent: AgentView) {
  return agent.kind === "smart_dca"
    ? { allowance: JOB_PUBLISH.smart_dca.allowance, policy: JOB_PUBLISH.smart_dca.policy, hbar: "" }
    : JOB_PUBLISH.order_manager;
}

/**
 * The owner's signatures for a Smart DCA or Order manager agent, from the wallet that made it: the USDC limit for its
 * own contract (DcaScheduler or the order vault, never the House vault), HBAR left on the vault for sells, then the
 * plan or the grant last, since that is what lets it act.
 */
export function JobSignatures({
  agent,
  budget,
  needs,
  allowanceOk,
  policyOk,
  ready,
}: {
  agent: AgentView;
  budget: Budget | null;
  needs: JobNeeds;
  allowanceOk: boolean;
  policyOk: boolean;
  ready: boolean;
}) {
  const { all } = useConnections();
  const session = useWalletConnectSession();
  const account = all.find((a) => a.accountId === agent.owner) ?? null;
  const owner = account?.accountId ?? null;
  const dca = agent.kind === "smart_dca";
  const allowanceFlow = useMoneyAction({ network: agent.net, accountId: owner, action: "spending-limit" });
  const hbarFlow = useMoneyAction({ network: agent.net, accountId: owner, action: "orders-hbar" });
  const planFlow = useMoneyAction({
    network: agent.net,
    accountId: owner,
    action: dca ? "dca-open" : "orders-grant",
  });
  if (!account) return <p className="text-body-3 text-neutral2">{JOB_PUBLISH.connectOwner(agent.owner)}</p>;
  const signer = { account, network: agent.net, native: signsNative(account, session.hederaAccounts) };
  const wallet = account.source === "test" ? null : account.wallet.name;
  const busy = allowanceFlow.busy || hbarFlow.busy || planFlow.busy;
  const labels = jobLabels(agent);
  const limits = agent.limits;
  const agentAddress = agent.evmAddress as `0x${string}` | null;

  const sign = async () => {
    const job = budget?.job;
    if (!limits || !agentAddress || !budget || !job) return;
    if (!allowanceOk && needs.allowanceUsd > 0) {
      const next = BigInt(Math.round((budget.allowanceUsd + needs.allowanceUsd) * UNIT));
      const end = await allowanceFlow.run(
        {
          action: "spending-limit",
          network: agent.net,
          account,
          token: "USDC",
          amount: next,
          prepare: () => setSpendingLimit(signer, next, job.spender),
        },
        { done: labels.allowance, failed: labels.allowance, quietDone: true },
      );
      if (end.phase !== "done") return;
    }
    if (needs.hbarShort > 0) {
      const tinybars = BigInt(Math.round(needs.hbarShort * TINYBARS));
      const end = await hbarFlow.run(
        {
          action: "orders-hbar",
          network: agent.net,
          account,
          token: "HBAR",
          amount: tinybars,
          to: agent.name,
          prepare: () => prepareDepositHbar(signer, tinybars),
        },
        { done: labels.hbar, failed: labels.hbar, quietDone: true },
      );
      if (end.phase !== "done") return;
    }
    if (policyOk) return;
    if (dca && agent.dca) {
      const plan = agent.dca;
      const periodS = SMART_DCA.periods.find((p) => p.id === plan.period)?.seconds ?? 86_400;
      await planFlow.run(
        {
          action: "dca-open",
          network: agent.net,
          account,
          token: "HBAR",
          amount: dcaDepositTinybars(agent.net),
          to: agent.name,
          prepare: () =>
            prepareOpenDca(signer, {
              agent: agentAddress,
              baseUsd: plan.baseUsd,
              minMul: plan.minMul,
              maxMul: plan.maxMul,
              periodS,
              firstDueS: firstDue(periodS, plan.atUtcHour),
              budgetUsd: limits.budgetUsd,
            }),
        },
        { done: labels.policy, failed: labels.policy, quietDone: true },
      );
    } else if (agent.orders) {
      const sizeUsd = agent.orders.sizeUsd;
      const untilS = limits.expiresDay ? limits.expiresDay * 86_400 : 0;
      await planFlow.run(
        {
          action: "orders-grant",
          network: agent.net,
          account,
          to: agent.name,
          prepare: () => prepareGrant(signer, agentAddress, sizeUsd, untilS),
        },
        { done: labels.policy, failed: labels.policy, quietDone: true },
      );
    }
  };

  const phase = planFlow.phase ?? hbarFlow.phase ?? allowanceFlow.phase;
  return (
    <div className="flex flex-col gap-2">
      <FlowStatus phase={phase} wallet={wallet} onRetry={() => void sign()} />
      <Button
        variant="branded"
        size="large"
        disabled={!ready || !budget?.job || busy}
        loading={busy}
        onClick={() => void sign()}
      >
        {!ready ? PUBLISHING.signWaiting : wallet ? PUBLISHING.sign(wallet) : PUBLISHING.signTest}
      </Button>
    </div>
  );
}
