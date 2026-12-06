"use client";

/**
 * The Create agent steps for the Liquidation guardian (flows/defi-jobs.md §3): the loan it guards with its trigger,
 * target and how it protects; its size per action; its budget, the HBAR it keeps for top-ups and everything the owner
 * signs; and its test read on the owner's own loan. Its terms are the ones `MorphoGuardian.guard` takes, so what the
 * owner sets here is what the contract holds the agent to.
 */
import {
  type AgentDraft,
  BORROW_RULES,
  collateralToTarget,
  GUARDIAN,
  GUARDIAN_FLOAT,
  NEWS_SOURCES,
  type Network,
  repayToTarget,
} from "@kakehiki/core";
import { useId } from "react";
import { useBorrow } from "@/borrow/api";
import { HealthBar, ownerOf } from "@/borrow/borrow-page";
import { CREATE, ENFORCER } from "@/copy/agents";
import { BORROW_FMT } from "@/copy/borrow";
import { GUARDIAN_COPY as G } from "@/copy/jobs";
import { formatUsd } from "@/format";
import { ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { RetryNote } from "@/kit/states";
import { useAccountSnapshot, useConnections } from "@/wallet/active-account";
import { Receipt } from "./create-jobs";
import { jobLimits } from "./draft";
import { Enforcer, Field, INPUT, MoneyInput, Toggle } from "./form";

type Update = (patch: Partial<AgentDraft>) => void;
type Guardian = NonNullable<AgentDraft["guardian"]>;

const SOURCES = ["both", "repay", "collateral"] as const;
const toggled = <T,>(list: readonly T[], item: T, on: boolean): T[] =>
  on ? [...new Set([...list, item])] : list.filter((x) => x !== item);
const h2 = (x: number) => x.toFixed(2);
const px5 = (x: number) => `$${x.toFixed(5)}`;

function setGuardian(draft: AgentDraft, update: Update, patch: Partial<Guardian>) {
  const guardian = { ...(draft.guardian as Guardian), ...patch };
  update({ guardian, limits: jobLimits({ ...draft, guardian }) });
}

/** The connected owner's loan on the borrow market, as the Borrow page reads it. */
function useOwnerLoan(net: Network) {
  const { active } = useConnections();
  const owner = ownerOf(active);
  const view = useBorrow(net, owner);
  const position = view.data?.position ?? null;
  return {
    account: active,
    view,
    lltv: view.data?.market?.lltv ?? 0.77,
    loan: position && position.debtUsd > 0 ? position : null,
  };
}

function HealthInput({
  id,
  value,
  min,
  max,
  onChange,
}: {
  id: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <input
      id={id}
      type="number"
      step={0.05}
      min={min}
      max={max}
      inputMode="decimal"
      className={cn(INPUT, "w-32 tabular-nums")}
      value={value}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n * 100) / 100);
      }}
    />
  );
}

export function GuardianInputsStep({
  net,
  draft,
  update,
}: {
  net: Network;
  draft: AgentDraft;
  update: Update;
}) {
  const g = draft.guardian as Guardian;
  const ids = { trigger: useId(), target: useId() };
  const { account, view, loan, lltv } = useOwnerLoan(net);
  const triggerPrice = loan ? (loan.debtUsd * g.trigger) / (loan.collateralHbar * lltv) : null;
  const targetLow = g.target < g.trigger + GUARDIAN.minGap - 1e-9;
  const inputs = draft.inputs;
  return (
    <div className="flex flex-col gap-6">
      <section aria-label={G.inputs.loan} className="flex flex-col gap-3 rounded-16 bg-surface2 p-4">
        <h3 className="text-body-2 text-neutral1">{G.inputs.loan}</h3>
        {!account ? (
          <p className="text-body-3 text-neutral2">{G.inputs.connect}</p>
        ) : view.isPending ? (
          <span role="status" className="h-10 animate-pulse rounded-12 bg-skeleton">
            <span className="sr-only">{G.inputs.loading}</span>
          </span>
        ) : view.isError ? (
          <RetryNote text={G.inputs.readFailed} onRetry={() => void view.refetch()} />
        ) : loan ? (
          <>
            <p className="text-body-3 text-neutral1 tabular-nums">
              {G.inputs.loanLine(
                BORROW_FMT.hbar(loan.collateralHbar),
                BORROW_FMT.usd(loan.debtUsd),
                BORROW_FMT.health(loan.health),
                loan.liquidationPrice ? BORROW_FMT.price(loan.liquidationPrice) : "—",
              )}
            </p>
            <HealthBar
              health={loan.health}
              marks={[
                { at: g.trigger, label: G.inputs.markTrigger(h2(g.trigger)) },
                { at: g.target, label: G.inputs.markTarget(h2(g.target)) },
              ]}
            />
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <p className="text-body-3 text-neutral1">{G.inputs.noLoan}</p>
              <p className="text-body-4 text-neutral2">{G.inputs.noLoanHint}</p>
            </div>
            <ButtonLink href="/borrow" size="small" emphasis="secondary">
              {G.inputs.noLoanFix}
            </ButtonLink>
          </div>
        )}
      </section>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field
          label={G.inputs.trigger}
          htmlFor={ids.trigger}
          hint={
            <span className="flex flex-col gap-1">
              <span>{triggerPrice ? G.inputs.triggerHint(px5(triggerPrice)) : G.inputs.triggerNoLoan}</span>
              <Enforcer who={["contract"]} />
            </span>
          }
        >
          <HealthInput
            id={ids.trigger}
            value={g.trigger}
            min={GUARDIAN.minTrigger}
            max={GUARDIAN.maxTrigger}
            onChange={(trigger) =>
              setGuardian(draft, update, {
                trigger,
                target: Math.max(g.target, Math.round((trigger + GUARDIAN.minGap) * 100) / 100),
              })
            }
          />
        </Field>
        <Field
          label={G.inputs.target}
          htmlFor={ids.target}
          hint={
            <span className="flex flex-col gap-1">
              <span className={targetLow ? "text-warning-ink" : undefined}>
                {targetLow ? G.inputs.targetLow : G.inputs.targetHint}
              </span>
              <Enforcer who={["contract"]} />
            </span>
          }
        >
          <HealthInput
            id={ids.target}
            value={g.target}
            min={1.15}
            max={GUARDIAN.maxTarget}
            onChange={(target) => setGuardian(draft, update, { target })}
          />
        </Field>
      </div>
      <Field label={G.inputs.source} hint={G.inputs.sourceHints[g.source]}>
        <div className="flex flex-wrap gap-2">
          {SOURCES.map((source) => (
            <Toggle
              key={source}
              on={g.source === source}
              onChange={() => setGuardian(draft, update, { source })}
            >
              {G.inputs.sources[source]}
            </Toggle>
          ))}
        </div>
      </Field>
      <Field label={G.inputs.sources2} hint={G.inputs.sourcesHint}>
        <div className="flex flex-wrap gap-2">
          {NEWS_SOURCES.map((s) => (
            <Toggle
              key={s.id}
              on={inputs.sources.includes(s.id)}
              onChange={(on) => update({ inputs: { ...inputs, sources: toggled(inputs.sources, s.id, on) } })}
            >
              {s.name}
            </Toggle>
          ))}
        </div>
      </Field>
    </div>
  );
}

export function GuardianLimitsStep({
  net,
  draft,
  update,
}: {
  net: Network;
  draft: AgentDraft;
  update: Update;
}) {
  const g = draft.guardian as Guardian;
  const id = useId();
  const limits = draft.limits;
  const { loan, lltv } = useOwnerLoan(net);
  // What the loan would need at the trigger, so the owner can size each action against it.
  const atTrigger = loan ? (loan.debtUsd * g.trigger) / (loan.collateralHbar * lltv) : null;
  const needRepay =
    loan && atTrigger ? repayToTarget(loan.collateralHbar, loan.debtUsd, atTrigger, g.target) : null;
  const needHbar =
    loan && atTrigger ? collateralToTarget(loan.collateralHbar, loan.debtUsd, atTrigger, g.target) : null;
  return (
    <div className="flex flex-col gap-6">
      <Field
        label={G.limits.perAction}
        htmlFor={id}
        hint={
          <span className="flex flex-col gap-1">
            <span>{G.limits.perActionHint}</span>
            <Enforcer who={["contract"]} />
          </span>
        }
      >
        <MoneyInput
          id={id}
          value={limits.perTradeUsd}
          max={100}
          onChange={(v) =>
            update({
              limits: { ...limits, perTradeUsd: v, budgetUsd: Math.max(limits.budgetUsd, v) },
            })
          }
        />
      </Field>
      <section aria-label={G.limits.rule} className="flex flex-col gap-2 rounded-16 bg-surface2 p-4">
        <h3 className="text-body-2 text-neutral1">{G.limits.rule}</h3>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body-3 text-neutral1 tabular-nums">
          {G.limits.ruleLines(h2(g.trigger), h2(g.target), formatUsd(limits.perTradeUsd)).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {needRepay !== null && needHbar !== null ? (
          <p className="text-body-3 text-neutral2 tabular-nums">
            {G.limits.example(h2(g.trigger), formatUsd(needRepay), needHbar.toFixed(2), h2(g.target))}
          </p>
        ) : null}
      </section>
    </div>
  );
}

export function GuardianBudgetStep({
  net,
  draft,
  update,
}: {
  net: Network;
  draft: AgentDraft;
  update: Update;
}) {
  const g = draft.guardian as Guardian;
  const ids = { budget: useId(), hbar: useId() };
  const limits = draft.limits;
  const { account, view } = useOwnerLoan(net);
  const snapshot = useAccountSnapshot(account).data;
  const freeHbar = snapshot ? Math.max(0, Number(snapshot.tinybars) / 1e8 - BORROW_RULES.keepHbar) : null;
  const tops = g.source !== "repay";
  const repays = g.source !== "collateral";
  const over = freeHbar !== null && g.hbarForTopUps > freeHbar;
  const guardian = view.data?.contracts?.guardian ?? "";
  const ends =
    limits.expiresDay === 0
      ? CREATE.limits.expiries.never.toLowerCase()
      : `until ${new Date(limits.expiresDay * 86_400_000).toISOString().slice(0, 10)}`;
  return (
    <div className="flex flex-col gap-6">
      <Field
        label={G.budget.total}
        htmlFor={ids.budget}
        hint={
          <span className="flex flex-col gap-1">
            <span>{G.budget.totalHint}</span>
            <Enforcer who={["contract", "hedera"]} />
          </span>
        }
      >
        <MoneyInput
          id={ids.budget}
          value={limits.budgetUsd}
          max={10_000}
          onChange={(v) => update({ limits: { ...limits, budgetUsd: v, perDayUsd: v } })}
        />
      </Field>
      {tops ? (
        <Field
          label={G.budget.hbar}
          htmlFor={ids.hbar}
          hint={
            <span className={over ? "text-warning-ink" : undefined}>
              {over ? G.budget.hbarOver : G.budget.hbarHint(freeHbar === null ? "—" : freeHbar.toFixed(2))}
            </span>
          }
        >
          <div className="flex items-center rounded-16 border border-surface3 bg-surface1 px-4 focus-within:border-accent1">
            <input
              id={ids.hbar}
              inputMode="decimal"
              className="w-full bg-transparent py-3 text-body-1 text-neutral1 tabular-nums outline-none"
              value={g.hbarForTopUps}
              onChange={(e) => {
                const n = Number(e.target.value.replace(/[^0-9.]/g, ""));
                if (Number.isFinite(n) && n >= 0)
                  setGuardian(draft, update, { hbarForTopUps: Math.min(n, 100_000) });
              }}
            />
            <span className="text-body-2 text-neutral2">HBAR</span>
          </div>
        </Field>
      ) : null}
      <Receipt
        rows={[
          [CREATE.budget.spender, `${G.budget.spender}${guardian ? ` · ${guardian}` : ""}`],
          ...(repays
            ? ([[CREATE.budget.token, G.budget.usdc(formatUsd(limits.budgetUsd))]] as [string, string][])
            : []),
          ...(tops && g.hbarForTopUps > 0
            ? ([[CREATE.budget.token, G.budget.whbar(g.hbarForTopUps.toFixed(2))]] as [string, string][])
            : []),
          [
            G.budget.guard,
            G.budget.guardValue(h2(g.trigger), h2(g.target), formatUsd(limits.perTradeUsd), ends),
          ],
          [CREATE.budget.fees, CREATE.budget.feesGuardian(GUARDIAN_FLOAT.startHbar)],
        ]}
        can={G.budget.canItems}
        never={G.budget.neverItems}
      />
      <p className="text-body-3 text-neutral2">{G.budget.revoke}</p>
    </div>
  );
}

// ── Test read ─────────────────────────────────────────────────────────────────────────────────────────────────

interface GuardianOptionView {
  kind: "repay" | "top_up";
  usd: number;
  hbar: number;
  healthAfter: number;
  reachesTarget: boolean;
  cappedBy: string | null;
}

export interface GuardianTestRead {
  job: "liquidation_guardian";
  atMs: number;
  condition?: string;
  position: { collateralHbar: number; debtUsd: number; health: number | null; usdPerHbar: number } | null;
  triggerPrice?: number;
  scenario?: { price: number; health: number };
  plan?: {
    options: GuardianOptionView[];
    pick: GuardianOptionView | null;
    why: string;
    condition: string | null;
  };
  verdict?: { action: "repay" | "top_up" | "hold"; why: string } | null;
  headlines?: { id: string; source: string; title: string; link: string; publishedMs: number }[];
  usage?: { model: string; costUsd: number };
}

function optionLine(o: GuardianOptionView): string {
  return o.kind === "repay"
    ? G.test.repay(formatUsd(o.usd), h2(o.healthAfter))
    : G.test.topUp(o.hbar.toFixed(2), formatUsd(o.usd), h2(o.healthAfter));
}

export function GuardianTestResult({
  result,
  costUsd,
}: {
  result: GuardianTestRead;
  costUsd: number | null;
}) {
  if (!result.position || !result.scenario || !result.plan)
    return <p className="rounded-16 border border-surface3 p-4 text-body-3 text-neutral2">{G.test.noLoan}</p>;
  const action = result.verdict?.action ?? result.plan.pick?.kind ?? "hold";
  const chosen = result.plan.options.find((o) => o.kind === action) ?? null;
  const tone = action === "hold" ? "bg-surface3 text-neutral1" : "bg-success-secondary text-success";
  const cost = costUsd ?? result.usage?.costUsd ?? 0;
  return (
    <div className="flex flex-col gap-4 rounded-16 border border-surface3 p-4">
      <div className="flex flex-col gap-2">
        <p className="text-body-3 text-neutral2 tabular-nums">
          {G.test.now(
            result.position.health === null ? "—" : h2(result.position.health),
            px5(result.position.usdPerHbar),
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-body-2 text-neutral1">
            {G.test.scenario(px5(result.scenario.price), h2(result.scenario.health))}
          </h3>
          <span className={cn("rounded-8 px-1.5 py-0.5 text-button-4", tone)}>{G.test.outcome[action]}</span>
        </div>
        <p className="text-body-1 text-neutral1 tabular-nums">
          {chosen ? optionLine(chosen) : result.plan.pick ? G.test.hold : G.test.cantAct}
        </p>
        <p className="text-body-3 text-neutral2">{result.verdict?.why ?? result.plan.why}</p>
      </div>
      {result.plan.options.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-body-2 text-neutral1">{G.test.options}</h3>
          <ul className="flex flex-col gap-1 rounded-12 bg-surface2 p-3 text-body-4 tabular-nums">
            {result.plan.options.map((o) => (
              <li key={o.kind} className="flex flex-wrap justify-between gap-x-3">
                <span className="text-neutral1">{optionLine(o)}</span>
                <span className="text-neutral2">
                  {o.reachesTarget
                    ? "reaches your target"
                    : `short · capped by ${o.cappedBy ?? "the market"}`}{" "}
                  · {ENFORCER.contract}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {result.headlines?.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-body-2 text-neutral1">{CREATE.test.saw}</h3>
          <ul className="flex flex-col gap-1 text-body-3">
            {result.headlines.slice(0, 5).map((h) => (
              <li key={h.id} className="flex gap-2">
                <span className="shrink-0 text-neutral2">
                  {NEWS_SOURCES.find((s) => s.id === h.source)?.name ?? h.source}
                </span>
                <a href={h.link} target="_blank" rel="noreferrer" className="text-neutral1 hover:underline">
                  {h.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {result.usage ? (
        <p className="text-body-4 text-neutral2">
          {CREATE.test.cost(`$${cost.toFixed(4)}`, result.usage.model)}
        </p>
      ) : null}
    </div>
  );
}
