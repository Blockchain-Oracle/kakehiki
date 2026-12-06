"use client";

/**
 * A Liquidation guardian's own tab on its home (flows/defi-jobs.md §3, guardian states): the loan it guards with its
 * health against the guard's trigger and target, what it is doing now in the owner's words, the guard as
 * MorphoGuardian holds it (budget left, spent, actions, end), and every repay, top-up and liquidation with its
 * decision. Read from Morpho and the guardian contract through the borrow API, the same read as the Borrow page.
 */
import { GUARDIAN_FLOAT } from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck, ShieldOff } from "lucide-react";
import type { Hex } from "viem";
import { useBorrow } from "@/borrow/api";
import { History, PositionCard } from "@/borrow/borrow-page";
import { RevokeGuard } from "@/borrow/revoke-guard";
import { BORROW_FMT } from "@/copy/borrow";
import { GUARDIAN_COPY as G } from "@/copy/jobs";
import { formatUsdRounded, shortAddress } from "@/format";
import { ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { RetryNote } from "@/kit/states";
import { readAccount } from "@/wallet/mirror";
import { hashscanContract, hashscanTx } from "@/wallet/sign";
import type { AgentStats, AgentView } from "./api";

type State = "no-loan" | "watching" | "acting" | "liquidatable" | "off";

export function guardianState(view: {
  health: number | null;
  debtUsd: number;
  trigger: number | null;
  live: boolean;
}): State {
  if (!view.live) return "off";
  if (view.debtUsd <= 0 || view.health === null) return "no-loan";
  if (view.health < 1) return "liquidatable";
  if (view.trigger !== null && view.health < view.trigger) return "acting";
  return "watching";
}

const TONE: Record<State, string> = {
  "no-loan": "bg-surface2 text-neutral1",
  watching: "bg-success-secondary text-success",
  acting: "bg-warning-secondary text-warning-ink",
  liquidatable: "bg-critical-secondary text-critical",
  off: "bg-surface2 text-neutral2",
};

/** Whose loan, in words, when the viewer isn't its owner: "House" or the owner's account. */
function ownerName(agent: AgentView): string {
  return agent.isHouse ? G.home.house : shortAddress(agent.owner);
}

export function GuardianTab({ agent, isOwner }: { agent: AgentView; isOwner: boolean }) {
  const owner = (agent.ownerEvm ?? null) as Hex | null;
  const query = useBorrow(agent.net, owner);
  if (!owner) return null;
  if (query.isPending) return <LoanSkeleton />;
  if (query.isError || !query.data)
    return <RetryNote text={G.home.readFailed} onRetry={() => void query.refetch()} />;
  const view = query.data;
  const guard = view.guard;
  const ours =
    guard !== null &&
    agent.evmAddress !== null &&
    guard.agent.toLowerCase() === agent.evmAddress.toLowerCase();
  const live = ours && (guard.untilS === 0 || guard.untilS * 1000 > Date.now());
  const position = view.position;
  const state = guardianState({
    health: position?.health ?? null,
    debtUsd: position?.debtUsd ?? 0,
    trigger: ours ? guard.trigger : null,
    live,
  });
  const Icon =
    state === "off" ? ShieldOff : state === "watching" || state === "no-loan" ? ShieldCheck : ShieldAlert;
  const mine = view.history.filter(
    (h) =>
      (h.kind === "guardian-repaid" || h.kind === "guardian-topped-up") &&
      agent.evmAddress !== null &&
      h.agent.toLowerCase() === agent.evmAddress.toLowerCase(),
  );
  const health = position?.health ?? null;
  const guarded = view.history.find((h) => h.kind === "guarded");
  return (
    <div className="flex flex-col gap-4">
      <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-20 p-4", TONE[state])}>
        <p className="flex items-center gap-2 text-body-2">
          <Icon aria-hidden className="size-5 shrink-0" />
          {state === "watching"
            ? G.home.states.watching(BORROW_FMT.health(health))
            : state === "acting"
              ? G.home.states.acting(BORROW_FMT.health(health), BORROW_FMT.health(guard?.trigger ?? null))
              : state === "liquidatable"
                ? G.home.states.liquidatable(BORROW_FMT.health(health))
                : state === "no-loan"
                  ? G.home.states.noLoan
                  : guard && !ours
                    ? G.home.states.moved
                    : G.home.states.off}
        </p>
        <ButtonLink href={isOwner ? "/borrow" : `/borrow?owner=${owner}`} size="small" emphasis="secondary">
          {G.home.view}
        </ButtonLink>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          {position && position.debtUsd > 0 ? (
            <PositionCard view={view} onAction={null} who={isOwner ? null : ownerName(agent)} />
          ) : (
            <p className="rounded-20 border border-surface3 p-5 text-body-3 text-neutral2">
              {G.home.noLoanCard}
            </p>
          )}
        </div>
        <section
          aria-label={G.home.guard}
          className="flex flex-col gap-3 rounded-20 border border-surface3 p-5"
        >
          <h2 className="text-subheading-1 text-neutral1">{G.home.guard}</h2>
          {ours && guard ? (
            <>
              <dl className="flex flex-col text-body-3">
                {[
                  [G.home.trigger, guard.trigger.toFixed(2)],
                  [G.home.target, guard.target.toFixed(2)],
                  [G.home.perAction, formatUsdRounded(guard.perActionUsd)],
                  [
                    G.home.budgetLeft,
                    G.home.budgetValue(
                      formatUsdRounded(guard.budgetLeftUsd),
                      formatUsdRounded(guard.spentUsd),
                    ),
                  ],
                  [G.home.actions, String(guard.actions)],
                  [
                    G.home.ends,
                    guard.untilS === 0
                      ? isOwner
                        ? G.home.noEnd
                        : G.home.noEndOther(ownerName(agent))
                      : new Date(guard.untilS * 1000).toISOString().slice(0, 10),
                  ],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="flex justify-between gap-3 border-t border-surface3 py-2 first:border-t-0"
                  >
                    <dt className="text-neutral2">{k}</dt>
                    <dd className="text-right text-neutral1 tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-body-3">
                {view.contracts?.guardian ? (
                  <HashscanLink href={hashscanContract(agent.net, view.contracts.guardian)}>
                    {G.home.contract}
                  </HashscanLink>
                ) : null}
                {guarded && "txHash" in guarded ? (
                  <HashscanLink href={hashscanTx(agent.net, guarded.txHash)}>{G.home.guardTx}</HashscanLink>
                ) : null}
              </div>
              {guard.budgetLeftUsd < guard.perActionUsd ? (
                <p className="rounded-12 bg-warning-secondary p-3 text-body-3 text-warning-ink">
                  {G.home.budgetLow}
                </p>
              ) : null}
              {isOwner ? <RevokeGuard network={agent.net} /> : null}
            </>
          ) : (
            <p className="text-body-3 text-neutral2">
              {guard && !ours ? G.home.states.moved : G.home.noGuard}
            </p>
          )}
        </section>
      </div>
      <History view={view} network={agent.net} owner={owner} mine={isOwner} />
      {mine.length === 0 ? <p className="text-body-3 text-neutral2">{G.home.noActions}</p> : null}
    </div>
  );
}

/** The Overview's headline for a guardian: the loan kept safe, its rescues, what it spent (D12's guardian measure). */
export function GuardianOverview({ agent, stats }: { agent: AgentView; stats: AgentStats | null }) {
  const m = stats?.measure ?? null;
  const owner = (agent.ownerEvm ?? null) as Hex | null;
  const query = useBorrow(agent.net, owner);
  const position = query.data?.position ?? null;
  const guard = query.data?.guard ?? null;
  const account = useQuery({
    queryKey: ["account", agent.net, agent.accountId],
    queryFn: () => readAccount(agent.net, agent.accountId as string),
    enabled: agent.accountId !== null,
    refetchInterval: 30_000,
  });
  const hbar = account.data ? Number(account.data.tinybars) / 1e8 : null;
  const trigger = guard?.trigger ?? agent.guardian?.trigger ?? null;
  const rescued = m?.value !== null && m?.value !== undefined ? Math.round(m.value * m.samples) : 0;
  return (
    <>
      <div className="flex flex-col gap-1 rounded-20 border border-surface3 p-5">
        <span className="text-body-3 text-neutral2">{G.home.overview.hint}</span>
        <span className="text-heading-2 tabular-nums">
          {m && m.samples > 0 && m.value !== null ? `${Math.round(m.value * 100)}%` : "–"}
        </span>
        <span className="text-body-3 text-neutral2">
          {m && m.samples > 0
            ? G.home.overview.line(rescued, m.samples, trigger?.toFixed(2) ?? "–", m.liquidations ?? 0)
            : G.home.overview.none}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          [G.home.overview.health, position?.health ? position.health.toFixed(2) : "–"],
          [
            G.home.overview.budgetLeft,
            guard
              ? G.home.overview.budgetOf(
                  formatUsdRounded(guard.budgetLeftUsd),
                  formatUsdRounded(guard.budgetLeftUsd + guard.spentUsd),
                )
              : "–",
          ],
          [
            G.home.overview.fees,
            hbar === null
              ? "–"
              : G.home.overview.feesValue(
                  hbar.toFixed(2),
                  Math.max(0, Math.floor((hbar - 0.6) / GUARDIAN_FLOAT.perRescueHbar)),
                ),
          ],
          [G.home.overview.decisions, String(stats?.decisions ?? 0)],
        ].map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 rounded-16 bg-surface2 px-4 py-3">
            <span className="text-body-4 text-neutral2">{label}</span>
            <span className="text-subheading-2 tabular-nums">{value}</span>
          </div>
        ))}
      </div>
    </>
  );
}

/** The Loan tab's own shape while Morpho and the guardian contract are read: the banner, the two cards, History. */
function LoanSkeleton() {
  return (
    <div role="status" aria-busy className="flex animate-pulse flex-col gap-4" aria-label={G.home.reading}>
      <div className="h-14 rounded-20 bg-surface2" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="h-72 rounded-20 bg-surface2" />
        <div className="h-72 rounded-20 bg-surface2" />
      </div>
      <div className="h-40 rounded-20 bg-surface2" />
      <p className="text-body-3 text-neutral2">{G.home.reading}</p>
    </div>
  );
}
