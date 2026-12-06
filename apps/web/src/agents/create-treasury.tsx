"use client";

/**
 * The Create agent steps for the Treasury agent (acceptance/S06.md row 9): the treasury it proposes for (one the owner
 * holds a seat in), the USDC share its owners want and how far it may drift; its most per proposal and per day; its
 * total; and its test read on the real treasury. It never signs: every move it proposes waits for the owners.
 */
import {
  type AgentDraft,
  CONDITIONS,
  NEWS_SOURCES,
  type Network,
  TREASURY_AGENT,
  TREASURY_FLOAT,
} from "@kakehiki/core";
import { Plus, Vault } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useId } from "react";
import { CREATE } from "@/copy/agents";
import { TREASURY_AGENT_COPY as T } from "@/copy/jobs";
import { formatUsd, formatUsdRounded } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { RetryNote } from "@/kit/states";
import { type TreasuryCard, useTreasuries } from "@/treasury/api";
import { holdingsOf, usdcShare } from "@/treasury/model";
import { useConnections } from "@/wallet/active-account";
import { Receipt } from "./create-jobs";
import { jobLimits } from "./draft";
import { Enforcer, Field, INPUT, MoneyInput, Toggle } from "./form";

/** HBAR headlines: Bitcoin Magazine writes about Bitcoin, so it isn't offered for a treasury's HBAR mix. */
const TREASURY_NEWS = NEWS_SOURCES.filter((s) => s.id !== "bitcoinmagazine");

type Update = (patch: Partial<AgentDraft>) => void;
type Treasury = NonNullable<AgentDraft["treasury"]>;

const toggled = <T,>(list: readonly T[], item: T, on: boolean): T[] =>
  on ? [...new Set([...list, item])] : list.filter((x) => x !== item);
const share1 = (x: number) => `${x.toFixed(x < 10 ? 1 : 0)}%`;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** A Treasury agent's starting terms for `account`: 60% USDC, acting past 10 points, $5 a proposal. */
export function freshTreasury(account: string): Treasury {
  return {
    account,
    targetUsdcPct: TREASURY_AGENT.defaultTargetUsdcPct,
    driftPct: TREASURY_AGENT.defaultDriftPct,
    maxMoveUsd: TREASURY_AGENT.defaultMaxMoveUsd,
  };
}

function setTreasury(draft: AgentDraft, update: Update, patch: Partial<Treasury>) {
  const treasury = { ...(draft.treasury as Treasury), ...patch };
  update({ treasury, limits: jobLimits({ ...draft, treasury }) });
}

/** The treasuries the connected account holds a seat in. */
function useSeats(net: Network) {
  const { active } = useConnections();
  const account = active?.accountId ?? null;
  return { account, list: useTreasuries(net, account) };
}

export function TreasuryInputsStep({
  net,
  draft,
  update,
}: {
  net: Network;
  draft: AgentDraft;
  update: Update;
}) {
  const ids = { target: useId(), drift: useId() };
  const asked = useSearchParams().get("treasury");
  const { account, list } = useSeats(net);
  const t = draft.treasury ?? null;
  const cards = list.data ?? [];
  const chosen = cards.find((c) => c.accountId === t?.account) ?? null;

  // The first time the list arrives, it picks the treasury the link named (Make a Treasury agent), or the first free one.
  useEffect(() => {
    if (!list.data?.length) return;
    if (t && list.data.some((c) => c.accountId === t.account)) return;
    const free = list.data.filter((c) => !c.agent?.live);
    const pick = free.find((c) => c.accountId === asked) ?? free[0];
    if (!pick) return;
    const treasury = { ...freshTreasury(pick.accountId), ...(t ? { ...t, account: pick.accountId } : {}) };
    update({ treasury, limits: jobLimits({ ...draft, treasury }) });
  }, [list.data, t, asked, draft, update]);

  const now = chosen ? usdcShare(chosen.balances) : null;
  const inputs = draft.inputs;
  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-3">
        <legend className="pb-1 text-body-2 text-neutral1">{T.inputs.treasury}</legend>
        <p className="text-body-3 text-neutral2">{T.inputs.treasuryHint}</p>
        {!account ? (
          <p className="rounded-16 bg-surface2 p-4 text-body-3 text-neutral2">{T.inputs.connect}</p>
        ) : list.isPending ? (
          <span role="status" className="h-16 animate-pulse rounded-16 bg-skeleton">
            <span className="sr-only">{T.inputs.loading}</span>
          </span>
        ) : list.isError ? (
          <RetryNote text={T.inputs.readFailed} onRetry={() => void list.refetch()} />
        ) : cards.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-16 bg-surface2 p-4">
            <div className="flex flex-col gap-1">
              <p className="text-body-3 text-neutral1">{T.inputs.none}</p>
              <p className="text-body-4 text-neutral2">{T.inputs.noneHint}</p>
            </div>
            <ButtonLink href="/treasury/new" size="small" emphasis="secondary">
              <Plus className="size-4" /> {T.inputs.noneFix}
            </ButtonLink>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {cards.map((c) => (
              <TreasuryChoice
                key={c.accountId}
                card={c}
                chosen={c.accountId === t?.account}
                onPick={() => setTreasury(draft, update, { account: c.accountId })}
              />
            ))}
          </div>
        )}
      </fieldset>
      {t ? (
        <div className="grid gap-6 sm:grid-cols-2">
          <Field
            label={T.inputs.target}
            htmlFor={ids.target}
            hint={
              <span className="flex flex-col gap-1">
                <span>{T.inputs.targetHint(100 - t.targetUsdcPct)}</span>
                {now !== null ? <span className="text-neutral1">{T.inputs.mixNow(share1(now))}</span> : null}
              </span>
            }
          >
            <div className="flex items-center gap-3">
              <input
                id={ids.target}
                type="range"
                min={0}
                max={100}
                step={5}
                value={t.targetUsdcPct}
                onChange={(e) => setTreasury(draft, update, { targetUsdcPct: Number(e.target.value) })}
                className="h-2 flex-1 accent-[var(--color-accent1)]"
              />
              <span className="w-12 text-right text-body-1 text-neutral1 tabular-nums">
                {t.targetUsdcPct}%
              </span>
            </div>
          </Field>
          <Field
            label={T.inputs.drift}
            htmlFor={ids.drift}
            hint={T.inputs.driftHint(
              clamp(t.targetUsdcPct - t.driftPct, 0, 100),
              clamp(t.targetUsdcPct + t.driftPct, 0, 100),
            )}
          >
            <div className="flex items-center rounded-16 border border-surface3 bg-surface1 px-4 focus-within:border-accent1">
              <input
                id={ids.drift}
                type="number"
                min={TREASURY_AGENT.minDriftPct}
                max={TREASURY_AGENT.maxDriftPct}
                step={1}
                value={t.driftPct}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value));
                  if (Number.isFinite(n))
                    setTreasury(draft, update, {
                      driftPct: clamp(n, TREASURY_AGENT.minDriftPct, TREASURY_AGENT.maxDriftPct),
                    });
                }}
                className={cn(INPUT, "border-0 bg-transparent px-0 tabular-nums focus:border-0")}
              />
              <span className="text-body-2 text-neutral2">{T.inputs.points}</span>
            </div>
          </Field>
        </div>
      ) : null}
      <Field label={T.inputs.sources} hint={T.inputs.sourcesHint}>
        <div className="flex flex-wrap gap-2">
          {TREASURY_NEWS.map((s) => (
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

function TreasuryChoice({
  card,
  chosen,
  onPick,
}: {
  card: TreasuryCard;
  chosen: boolean;
  onPick: () => void;
}) {
  const v = holdingsOf(card.balances);
  const share = usdcShare(card.balances);
  const taken = !!card.agent?.live;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      disabled={taken}
      onClick={onPick}
      className={cn(
        "flex items-center gap-3 rounded-16 border p-3 text-left transition-colors",
        chosen ? "border-accent1 bg-accent2" : "border-surface3 hover:bg-surface1-hovered",
        taken && "cursor-not-allowed opacity-60 hover:bg-transparent",
      )}
    >
      <AccountAvatar seed={card.accountId} size={36} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate text-body-2 text-neutral1">{card.name}</span>
          {taken && card.agent ? (
            <span className="shrink-0 rounded-8 bg-surface3 px-1.5 text-button-4 text-neutral2">
              {T.inputs.hasAgent(card.agent.name)}
            </span>
          ) : null}
        </span>
        <span className="text-body-4 text-neutral2 tabular-nums">
          {card.accountId} ·{" "}
          {T.inputs.row(
            `${card.threshold} of ${card.owners}`,
            v.usd === null ? `${v.hbar.toFixed(2)} HBAR` : formatUsdRounded(v.usd),
          )}
          {share !== null ? ` · ${share1(share)} USDC` : ""}
        </span>
      </span>
      <Vault aria-hidden className="size-4 shrink-0 text-neutral2" />
    </button>
  );
}

export function TreasuryLimitsStep({ draft, update }: { draft: AgentDraft; update: Update }) {
  const t = draft.treasury as Treasury | null;
  const ids = { max: useId(), day: useId() };
  const limits = draft.limits;
  if (!t) return <p className="text-body-3 text-neutral2">{T.inputs.treasuryHint}</p>;
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Field
          label={T.limits.maxMove}
          htmlFor={ids.max}
          hint={
            <span className="flex flex-col gap-1">
              <span>{T.limits.maxMoveHint}</span>
              <Enforcer who={["gate"]} />
            </span>
          }
        >
          <MoneyInput
            id={ids.max}
            value={t.maxMoveUsd}
            max={TREASURY_AGENT.maxMoveUsd}
            onChange={(v) =>
              setTreasury(draft, update, { maxMoveUsd: Math.max(TREASURY_AGENT.minMoveUsd, v) })
            }
          />
        </Field>
        <Field
          label={T.limits.perDay}
          htmlFor={ids.day}
          hint={
            <span className="flex flex-col gap-1">
              <span>{T.limits.perDayHint}</span>
              <Enforcer who={["gate"]} />
            </span>
          }
        >
          <MoneyInput
            id={ids.day}
            value={limits.perDayUsd}
            max={1_000}
            onChange={(v) =>
              update({
                limits: {
                  ...limits,
                  perDayUsd: Math.max(v, t.maxMoveUsd),
                  budgetUsd: Math.max(limits.budgetUsd, v),
                },
              })
            }
          />
        </Field>
      </div>
      <section aria-label={T.limits.rule} className="flex flex-col gap-2 rounded-16 bg-surface2 p-4">
        <h3 className="text-body-2 text-neutral1">{T.limits.rule}</h3>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body-3 text-neutral1 tabular-nums">
          {T.limits.ruleLines(t.targetUsdcPct, t.driftPct, formatUsd(t.maxMoveUsd)).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function TreasuryBudgetStep({
  net,
  draft,
  update,
}: {
  net: Network;
  draft: AgentDraft;
  update: Update;
}) {
  const t = draft.treasury as Treasury | null;
  const id = useId();
  const limits = draft.limits;
  const { list } = useSeats(net);
  const card = list.data?.find((c) => c.accountId === t?.account) ?? null;
  if (!t) return <p className="text-body-3 text-neutral2">{T.inputs.treasuryHint}</p>;
  return (
    <div className="flex flex-col gap-6">
      <Field
        label={T.budget.total}
        htmlFor={id}
        hint={
          <span className="flex flex-col gap-1">
            <span>{T.budget.totalHint}</span>
            <Enforcer who={["gate"]} />
          </span>
        }
      >
        <MoneyInput
          id={id}
          value={limits.budgetUsd}
          max={10_000}
          onChange={(v) => update({ limits: { ...limits, budgetUsd: Math.max(v, limits.perDayUsd) } })}
        />
      </Field>
      <Receipt
        rows={[
          [
            T.budget.treasury,
            card ? T.budget.treasuryValue(card.name, card.accountId, card.threshold, card.owners) : t.account,
          ],
          [T.budget.proposes, T.budget.proposesValue(formatUsd(t.maxMoveUsd), formatUsd(limits.perDayUsd))],
          [CREATE.budget.fees, T.budget.fees(TREASURY_FLOAT.startHbar)],
        ]}
        can={T.budget.canItems}
        never={T.budget.neverItems}
      />
      <p className="text-body-3 text-neutral2">{T.budget.stop}</p>
    </div>
  );
}

/** The autonomy a Treasury agent has, fixed: it proposes and the owners sign (`kind-treasury-autonomy`). */
export function TreasuryAutonomy() {
  return (
    <div className="flex flex-col gap-1 rounded-16 border border-accent1 bg-accent2 p-3">
      <span className="text-body-2 text-neutral1">{CREATE.publish.ownersSign}</span>
      <span className="text-body-4 text-neutral2">{CONDITIONS["kind-treasury-autonomy"].copy}</span>
    </div>
  );
}

// ── Test read ─────────────────────────────────────────────────────────────────────────────────────────────────

type PickView =
  | { kind: "swap"; from: "HBAR" | "USDC"; usd: number; hbar: number; shareAfter: number }
  | { kind: "allowance"; usd: number; forSwapUsd: number };

export interface TreasuryTestRead {
  job: "treasury";
  atMs: number;
  condition?: string;
  holdings?: { hbar: number; usdc: number; usdPerHbar: number };
  plan?: {
    pick: PickView | null;
    why: string;
    condition: string | null;
    sharePct: number | null;
    totalUsd: number;
    checks: { name: string; limit: string; value: string; pass: boolean }[];
  };
  verdict?: { action: "propose" | "hold"; why: string } | null;
  headlines?: { id: string; source: string; title: string; link: string; publishedMs: number }[];
  usage?: { model: string; costUsd: number };
}

function pickLine(p: PickView): string {
  if (p.kind === "allowance") return T.test.allowance(formatUsd(p.usd));
  return p.from === "HBAR"
    ? T.test.swapHbar(p.hbar.toFixed(2), formatUsd(p.usd), share1(p.shareAfter))
    : T.test.swapUsdc(formatUsd(p.usd), p.hbar.toFixed(2), share1(p.shareAfter));
}

export function TreasuryTestResult({
  result,
  costUsd,
}: {
  result: TreasuryTestRead;
  costUsd: number | null;
}) {
  if (result.condition === "treasury-not-owner" || !result.plan || !result.holdings)
    return (
      <p className="rounded-16 border border-surface3 p-4 text-body-3 text-neutral2">{T.test.notOwner}</p>
    );
  const plan = result.plan;
  const proposes =
    plan.pick !== null && (plan.pick.kind === "allowance" || result.verdict?.action !== "hold");
  const outcome = plan.pick === null ? "none" : proposes ? "propose" : "hold";
  const tone = outcome === "propose" ? "bg-success-secondary text-success" : "bg-surface3 text-neutral1";
  const cost = costUsd ?? result.usage?.costUsd ?? 0;
  return (
    <div className="flex flex-col gap-4 rounded-16 border border-surface3 p-4">
      <div className="flex flex-col gap-2">
        <p className="text-body-3 text-neutral2 tabular-nums">
          {T.test.now(
            plan.sharePct === null ? "—" : share1(plan.sharePct),
            formatUsd(plan.totalUsd),
            `$${result.holdings.usdPerHbar.toFixed(5)}`,
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-body-2 text-neutral1">{T.test.would}</h3>
          <span className={cn("rounded-8 px-1.5 py-0.5 text-button-4", tone)}>{T.test.outcome[outcome]}</span>
        </div>
        <p className="text-body-1 text-neutral1 tabular-nums">
          {plan.pick && proposes ? pickLine(plan.pick) : T.test.nothing}
        </p>
        <p className="text-body-3 text-neutral2">{result.verdict?.why ?? plan.why}</p>
      </div>
      {plan.checks.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-body-2 text-neutral1">{T.test.checks}</h3>
          <ul className="flex flex-col gap-1 rounded-12 bg-surface2 p-3 text-body-4 tabular-nums">
            {plan.checks.map((c) => (
              <li key={c.name} className="flex flex-wrap justify-between gap-x-3">
                <span className="text-neutral1">{c.name}</span>
                <span className={c.pass ? "text-neutral2" : "text-warning-ink"}>
                  {c.value} · {c.limit}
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
