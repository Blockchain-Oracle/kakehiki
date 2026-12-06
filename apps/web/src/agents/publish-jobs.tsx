"use client";

import { SMART_DCA, USDC_DECIMALS } from "@kakehiki/core";
import { guardianSpender, hbarUnits, prepareGuard, prepareWrap } from "@/borrow/sign";
import { PUBLISHING } from "@/copy/agents";
import { JOB_PUBLISH } from "@/copy/jobs";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { Button } from "@/kit/button";
import { allowToken, setSpendingLimit } from "@/wallet/account-actions";
import { useConnections } from "@/wallet/active-account";
import { signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import type { AgentView, Budget } from "./api";
import { dcaDepositTinybars, firstDue, prepareDepositHbar, prepareGrant, prepareOpenDca } from "./jobs-sign";

const UNIT = 10 ** USDC_DECIMALS;
const TINYBARS = 1e8;

/** What a Smart DCA, Order manager or Liquidation guardian agent still needs its owner to sign before it can act. */
export interface JobNeeds {
  /** USDC its contract may draw on: the plan's budget, the buy orders' or the guard's (0 when it draws none). */
  allowanceUsd: number;
  /** HBAR still to leave on the order vault for sells, or to wrap and allow for a guardian's top-ups. */
  hbarShort: number;
  /** It keeps HBAR for its job (sells, or top-ups): the HBAR step shows. */
  sells: boolean;
}

export function isJobAgent(agent: Pick<AgentView, "kind">): boolean {
  return (
    agent.kind === "smart_dca" ||
    agent.kind === "order_manager" ||
    agent.kind === "liquidation_guardian" ||
    agent.kind === "treasury"
  );
}

export function jobNeeds(agent: AgentView, budget: Budget | null): JobNeeds | null {
  const budgetUsd = agent.limits?.budgetUsd ?? 0;
  if (agent.kind === "smart_dca") return { allowanceUsd: budgetUsd, hbarShort: 0, sells: false };
  if (agent.kind === "liquidation_guardian") {
    const g = agent.guardian ?? null;
    const job = budget?.job?.kind === "liquidation_guardian" ? budget.job : null;
    const tops = g !== null && g.source !== "repay" && g.hbarForTopUps > 0;
    const ready = job ? Math.min(job.whbarHeld, job.whbarAllowed) : 0;
    return {
      allowanceUsd: g?.source === "collateral" ? 0 : budgetUsd,
      hbarShort: tops ? Math.max(0, (g?.hbarForTopUps ?? 0) - ready) : 0,
      sells: tops,
    };
  }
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
  if (agent.kind === "liquidation_guardian") return JOB_PUBLISH.liquidation_guardian;
  return agent.kind === "smart_dca"
    ? { allowance: JOB_PUBLISH.smart_dca.allowance, policy: JOB_PUBLISH.smart_dca.policy, hbar: "" }
    : JOB_PUBLISH.order_manager;
}

/**
 * The owner's signatures for a Smart DCA, Order manager or Liquidation guardian agent, from the wallet that made it:
 * the USDC limit for its own contract (DcaScheduler, the order vault or MorphoGuardian, never the House vault), HBAR
 * left on the vault for sells or wrapped and allowed for top-ups, then the plan, grant or guard last, since that is
 * what lets it act.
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
  const guardian = agent.kind === "liquidation_guardian";
  const allowanceFlow = useMoneyAction({ network: agent.net, accountId: owner, action: "spending-limit" });
  const hbarFlow = useMoneyAction({ network: agent.net, accountId: owner, action: "orders-hbar" });
  const planFlow = useMoneyAction({
    network: agent.net,
    accountId: owner,
    action: dca ? "dca-open" : guardian ? "guardian-set" : "orders-grant",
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
      // A guard spends from one limit of its own: set it to the budget. A plan or orders add to what's there.
      const next = BigInt(
        Math.round((guardian ? needs.allowanceUsd : budget.allowanceUsd + needs.allowanceUsd) * UNIT),
      );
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
    if (guardian && job.kind === "liquidation_guardian" && needs.hbarShort > 0 && agent.guardian) {
      // Top-ups: the account can hold WHBAR, the HBAR it keeps wrapped, and the guardian's limit on it.
      const want = agent.guardian.hbarForTopUps;
      const base = { network: agent.net, account };
      const steps = [
        ...(job.whbarAssociated
          ? []
          : [{ ...base, action: "allow-whbar" as const, prepare: () => allowToken(signer, "WHBAR") }]),
        ...(job.whbarHeld < want - 1e-8
          ? [
              {
                ...base,
                action: "wrap" as const,
                token: "HBAR" as const,
                amount: hbarUnits(want - job.whbarHeld),
                prepare: () => prepareWrap(signer, want - job.whbarHeld),
              },
            ]
          : []),
        ...(job.whbarAllowed < want - 1e-8
          ? [
              {
                ...base,
                action: "spending-limit" as const,
                token: "WHBAR" as const,
                amount: hbarUnits(want),
                to: "MorphoGuardian",
                prepare: () => setSpendingLimit(signer, hbarUnits(want), guardianSpender(agent.net), "WHBAR"),
              },
            ]
          : []),
      ];
      for (const spec of steps) {
        const end = await planFlow.run(spec, { done: labels.hbar, failed: labels.hbar, quietDone: true });
        if (end.phase !== "done") return;
      }
    }
    if (!guardian && needs.hbarShort > 0) {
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
    if (guardian && agent.guardian) {
      const terms = agent.guardian;
      await planFlow.run(
        {
          action: "guardian-set",
          network: agent.net,
          account,
          to: agent.name,
          prepare: () =>
            prepareGuard(signer, {
              agent: agentAddress,
              perActionUsd: limits.perTradeUsd,
              budgetUsd: limits.budgetUsd,
              trigger: terms.trigger,
              target: terms.target,
              untilS: limits.expiresDay ? limits.expiresDay * 86_400 : 0,
            }),
        },
        { done: labels.policy, failed: labels.policy, quietDone: true },
      );
    } else if (dca && agent.dca) {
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
