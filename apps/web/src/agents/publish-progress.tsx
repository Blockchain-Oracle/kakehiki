"use client";

import { USDC_DECIMALS } from "@kakehiki/core";
import {
  Check,
  CircleAlert,
  Coins,
  Fingerprint,
  Image,
  KeyRound,
  ListChecks,
  Radio,
  ShieldCheck,
  UserRound,
  Vault,
  Wallet,
} from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { PUBLISHING } from "@/copy/agents";
import { FlowStatus } from "@/flow/flow-status";
import { useMoneyAction } from "@/flow/use-money-action";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { setSpendingLimit } from "@/wallet/account-actions";
import { useConnections } from "@/wallet/active-account";
import { hashscanAccount, hashscanTopic, signsNative } from "@/wallet/sign";
import { useWalletConnectSession } from "@/wallet/WalletProvider";
import { type AgentView, type Budget, useBudget } from "./api";
import { prepareSetPolicy } from "./policy";
import { isJobAgent, JobSignatures, jobLabels, jobNeeds } from "./publish-jobs";

const UNIT = 10 ** USDC_DECIMALS;

type Row = {
  id: string;
  label: string;
  icon: ReactNode;
  by: "us" | "you";
  done: boolean;
  link?: { href: string; text: string } | null;
};

/**
 * Publishing, step by step, as the worker takes each one (its key, account, topic, picture, profile, memo, ERC-8004)
 * and then the owner's two signatures (the spending limit its calls draw on, and its limits on chain), each with its
 * HashScan link. Shown in the publish review and on the agent's home until it is live; closing either resumes here.
 */
export function PublishProgress({ agent, onLive }: { agent: AgentView; onLive?: () => void }) {
  const budget = useBudget(agent.id, agent.accountId !== null);
  const net = agent.net;
  const step = agent.publishStep;
  const live = agent.state === "active" || agent.state === "paused";
  // A Smart DCA or Order manager agent signs on its own contract: its USDC limit, HBAR for sells, its plan or grant.
  const needs = isJobAgent(agent) ? jobNeeds(agent, budget.data ?? null) : null;
  // A Treasury agent's owner signs nothing at publish: it only proposes, and the owners sign each proposal.
  const treasury = agent.kind === "treasury" ? (agent.treasury?.account ?? null) : null;
  const allowanceNeeded = treasury ? 0 : needs ? needs.allowanceUsd : (agent.limits?.budgetUsd ?? 0);
  const allowanceOk = (budget.data?.allowanceUsd ?? 0) >= allowanceNeeded - 1e-9;
  const policyOk = budget.data?.live === true || live;
  const hbarOk = !needs || (budget.data !== undefined && needs.hbarShort <= 1e-8);
  const labels = needs ? jobLabels(agent) : null;
  const fired = useRef(false);
  useEffect(() => {
    if (live && !fired.current) {
      fired.current = true;
      onLive?.();
    }
  }, [live, onLive]);

  const rows: Row[] = [
    { id: "key", label: PUBLISHING.steps.key, icon: <KeyRound />, by: "us", done: step >= 1 },
    {
      id: "account",
      label: PUBLISHING.steps.account,
      icon: <UserRound />,
      by: "us",
      done: step >= 2,
      link: agent.accountId ? { href: hashscanAccount(net, agent.accountId), text: agent.accountId } : null,
    },
    {
      id: "topic",
      label: PUBLISHING.steps.topic,
      icon: <ListChecks />,
      by: "us",
      done: step >= 3,
      link: agent.decisionTopicId
        ? { href: hashscanTopic(net, agent.decisionTopicId), text: agent.decisionTopicId }
        : null,
    },
    {
      id: "picture",
      label: PUBLISHING.steps.picture,
      icon: <Image />,
      by: "us",
      done: step >= 4,
      link: agent.pictureTopicId
        ? { href: hashscanTopic(net, agent.pictureTopicId), text: agent.pictureTopicId }
        : null,
    },
    {
      id: "profile",
      label: PUBLISHING.steps.profile,
      icon: <Fingerprint />,
      by: "us",
      done: step >= 5,
      link: agent.profileTopicId
        ? { href: hashscanTopic(net, agent.profileTopicId), text: agent.profileTopicId }
        : null,
    },
    { id: "memo", label: PUBLISHING.steps.memo, icon: <Radio />, by: "us", done: step >= 6 },
    {
      id: "erc8004",
      label: net === "mainnet" ? PUBLISHING.steps.erc8004Mainnet : PUBLISHING.steps.erc8004,
      icon: <ShieldCheck />,
      by: "us",
      done: step >= 7,
      link: agent.erc8004Id ? { href: `/api/agents/${agent.id}/erc8004`, text: `#${agent.erc8004Id}` } : null,
    },
    ...(!treasury && (allowanceNeeded > 0 || !needs)
      ? [
          {
            id: "allowance",
            label: labels?.allowance ?? PUBLISHING.steps.allowance,
            icon: <Wallet />,
            by: "you" as const,
            done: allowanceOk,
          },
        ]
      : []),
    ...(needs?.sells
      ? [{ id: "hbar", label: labels?.hbar ?? "", icon: <Coins />, by: "you" as const, done: hbarOk || live }]
      : []),
    treasury
      ? {
          id: "policy",
          label: PUBLISHING.steps.treasury(treasury),
          icon: <Vault />,
          by: "us",
          done: live,
          link: { href: hashscanAccount(net, treasury), text: treasury },
        }
      : {
          id: "policy",
          label: labels?.policy ?? PUBLISHING.steps.policy,
          icon: <ShieldCheck />,
          by: "you",
          done: policyOk,
        },
    { id: "live", label: PUBLISHING.steps.live, icon: <Check />, by: "us", done: live },
  ];
  const ours = rows.filter((r) => r.by === "us" && r.id !== "live");
  const firstOpen = rows.findIndex((r) => !r.done);

  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col">
        {rows.map((row, i) => {
          const now = i === firstOpen || (row.by === "you" && !row.done && agent.accountId !== null);
          return (
            <li key={row.id} className="relative flex gap-3">
              {i < rows.length - 1 ? (
                <span
                  aria-hidden
                  className="absolute top-8 -bottom-2 left-[11px] border-l-2 border-dotted border-surface3"
                />
              ) : null}
              <span className="relative mt-2 flex size-6 shrink-0 items-center justify-center">
                {now && !row.done ? (
                  <span aria-hidden className="absolute inset-0 animate-pulse-ring rounded-full bg-accent1" />
                ) : null}
                <span
                  aria-hidden
                  className={cn(
                    "relative flex size-6 items-center justify-center rounded-full [&_svg]:size-3.5",
                    row.done ? "bg-success text-on-fill" : "bg-surface2",
                    !row.done && !now && "opacity-50",
                  )}
                >
                  {row.done ? <Check strokeWidth={3} /> : row.icon}
                </span>
              </span>
              <div className="flex min-h-10 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 py-2">
                <span className={cn("text-body-2", row.done || now ? "text-neutral1" : "text-neutral2")}>
                  {row.label}
                  <span className="sr-only">{row.done ? " ✓" : ""}</span>
                </span>
                <span className="flex items-center gap-2 text-body-4 text-neutral2">
                  {row.link ? (
                    <HashscanLink href={row.link.href} className="font-mono">
                      {row.link.text}
                    </HashscanLink>
                  ) : (
                    <span>{row.by === "you" ? PUBLISHING.byYou : PUBLISHING.byUs}</span>
                  )}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      {agent.publishError && !live ? (
        <p className="flex items-start gap-2 rounded-12 bg-warning-secondary p-3 text-body-3 text-warning-ink">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {PUBLISHING.stuck(agent.publishError)}
        </p>
      ) : null}
      {!live && needs && (!allowanceOk || !policyOk || !hbarOk) ? (
        <JobSignatures
          agent={agent}
          budget={budget.data ?? null}
          needs={needs}
          allowanceOk={allowanceOk}
          policyOk={policyOk}
          ready={agent.evmAddress !== null && ours.slice(0, 2).every((r) => r.done)}
        />
      ) : null}
      {!live && !needs && !treasury && (!allowanceOk || !policyOk) ? (
        <OwnerSignatures
          agent={agent}
          budget={budget.data ?? null}
          allowanceOk={allowanceOk}
          policyOk={policyOk}
          ready={agent.evmAddress !== null && ours.slice(0, 2).every((r) => r.done)}
        />
      ) : null}
    </div>
  );
}

/** The owner's two signatures, from the wallet that made the agent: the spending limit, then its limits on chain. */
function OwnerSignatures({
  agent,
  budget,
  allowanceOk,
  policyOk,
  ready,
}: {
  agent: AgentView;
  budget: Budget | null;
  allowanceOk: boolean;
  policyOk: boolean;
  ready: boolean;
}) {
  const { all } = useConnections();
  const session = useWalletConnectSession();
  const account = all.find((a) => a.accountId === agent.owner) ?? null;
  const allowanceFlow = useMoneyAction({
    network: agent.net,
    accountId: account?.accountId ?? null,
    action: "spending-limit",
  });
  const policyFlow = useMoneyAction({
    network: agent.net,
    accountId: account?.accountId ?? null,
    action: "agent-limits",
  });
  if (!account) return <p className="text-body-3 text-neutral2">{PUBLISHING.connectOwner(agent.owner)}</p>;
  const signer = { account, network: agent.net, native: signsNative(account, session.hederaAccounts) };
  const wallet = account.source === "test" ? null : account.wallet.name;
  const busy = allowanceFlow.busy || policyFlow.busy;
  const limits = agent.limits;

  const sign = async () => {
    if (!limits || !agent.evmAddress || !budget) return;
    if (!allowanceOk) {
      const next = BigInt(Math.round((budget.allowanceUsd + limits.budgetUsd) * UNIT));
      const end = await allowanceFlow.run(
        {
          action: "spending-limit",
          network: agent.net,
          account,
          token: "USDC",
          amount: next,
          prepare: () => setSpendingLimit(signer, next),
        },
        { done: PUBLISHING.steps.allowance, failed: PUBLISHING.steps.allowance, quietDone: true },
      );
      if (end.phase !== "done") return;
    }
    if (!policyOk) {
      await policyFlow.run(
        {
          action: "agent-limits",
          network: agent.net,
          account,
          to: agent.name,
          prepare: () =>
            prepareSetPolicy(signer, agent.evmAddress as `0x${string}`, {
              perTradeUsd: limits.perTradeUsd,
              perDayUsd: limits.perDayUsd,
              assets: agent.inputs?.assets ?? [],
              cadences: agent.inputs?.cadences ?? [],
              expiresDay: limits.expiresDay,
            }),
        },
        { done: PUBLISHING.steps.policy, failed: PUBLISHING.steps.policy, quietDone: true },
      );
    }
  };

  const phase = policyFlow.phase ?? allowanceFlow.phase;
  return (
    <div className="flex flex-col gap-2">
      <FlowStatus phase={phase} wallet={wallet} onRetry={() => void sign()} />
      <Button
        variant="branded"
        size="large"
        disabled={!ready || !budget || busy}
        loading={busy}
        onClick={() => void sign()}
      >
        {!ready ? PUBLISHING.signWaiting : wallet ? PUBLISHING.sign(wallet) : PUBLISHING.signTest}
      </Button>
    </div>
  );
}

/** The worker's steps (key, account, topic, picture, profile, memo, ERC-8004) and the owner's policy. */
export const PUBLISH_STEPS_COUNT = 8;
