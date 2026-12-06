"use client";

/**
 * The Create agent steps for Smart DCA and the Order manager (flows/defi-jobs.md §1–2): what it buys or keeps, its
 * size range or order size, its budget and what the owner will sign, and its test read. The stepper (create-agent)
 * picks these by kind; the form pieces are the same as the News trader's.
 */
import {
  AGENT_FLOAT,
  type AgentDraft,
  type EntityId,
  JOBS,
  NEWS_SOURCES,
  type Network,
  ORDER_MANAGER,
  SMART_DCA,
} from "@kakehiki/core";
import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import { useId } from "react";
import { Mark } from "@/components/brand/Logo";
import { CREATE, ENFORCER } from "@/copy/agents";
import { DCA_COPY, fmt, ORDERS_COPY } from "@/copy/jobs";
import { formatUsd } from "@/format";
import { cn } from "@/kit/cn";
import { useLive } from "@/live/stream";
import { readUsdcAllowance } from "@/wallet/mirror";
import { jobLimits } from "./draft";
import { Enforcer, Field, INPUT, MoneyInput, Toggle } from "./form";
import { dcaDepositTinybars, firstDue } from "./jobs-sign";
import { utcDay } from "./policy";

type Update = (patch: Partial<AgentDraft>) => void;
type Dca = NonNullable<AgentDraft["dca"]>;
type Orders = NonNullable<AgentDraft["orders"]>;

const toggled = <T,>(list: readonly T[], item: T, on: boolean): T[] =>
  on ? [...new Set([...list, item])] : list.filter((x) => x !== item);
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const px5 = (x: number) => `$${x.toFixed(5)}`;
const hbar = (tinybars: bigint | number) => (Number(tinybars) / 1e8).toFixed(2);

function setDca(draft: AgentDraft, update: Update, patch: Partial<Dca>) {
  const dca = { ...(draft.dca as Dca), ...patch };
  update({ dca, limits: jobLimits({ ...draft, dca }) });
}

function setOrders(draft: AgentDraft, update: Update, patch: Partial<Orders>) {
  const orders = { ...(draft.orders as Orders), ...patch };
  update({ orders, limits: jobLimits({ ...draft, orders }) });
}

function Sources({
  draft,
  update,
  label,
  hint,
}: {
  draft: AgentDraft;
  update: Update;
  label: string;
  hint: string;
}) {
  const inputs = draft.inputs;
  return (
    <Field label={label} hint={hint}>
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
  );
}

function hbarPrice(net: Network, live: ReturnType<typeof useLive>): number | null {
  return live.net === net ? (live.prices.HBAR?.price ?? null) : null;
}

// ── Smart DCA ─────────────────────────────────────────────────────────────────────────────────────────────────

export function DcaInputsStep({ draft, update }: { draft: AgentDraft; update: Update }) {
  const dca = draft.dca as Dca;
  const ids = { base: useId(), at: useId() };
  const periodS = SMART_DCA.periods.find((p) => p.id === dca.period)?.seconds ?? 86_400;
  const first = new Date(firstDue(periodS, dca.atUtcHour) * 1000);
  const when = `${first.toISOString().slice(5, 10).replace("-", "/")} ${first.toISOString().slice(11, 16)}`;
  return (
    <div className="flex flex-col gap-6">
      <Field label={DCA_COPY.inputs.base} htmlFor={ids.base} hint={DCA_COPY.inputs.baseHint}>
        <MoneyInput
          id={ids.base}
          value={dca.baseUsd}
          max={100}
          onChange={(v) => setDca(draft, update, { baseUsd: v })}
        />
      </Field>
      <Field label={DCA_COPY.inputs.period}>
        <div className="flex flex-wrap gap-2">
          {SMART_DCA.periods.map((p) => (
            <Toggle
              key={p.id}
              on={dca.period === p.id}
              onChange={() => setDca(draft, update, { period: p.id })}
            >
              {DCA_COPY.inputs.periods[p.id]}
            </Toggle>
          ))}
        </div>
      </Field>
      {dca.period === "hourly" ? (
        <p className="text-body-3 text-neutral2">{DCA_COPY.inputs.firstBuy(when)}</p>
      ) : (
        <Field label={DCA_COPY.inputs.at} htmlFor={ids.at} hint={DCA_COPY.inputs.firstBuy(when)}>
          <select
            id={ids.at}
            className={cn(INPUT, "w-40")}
            value={dca.atUtcHour}
            onChange={(e) => setDca(draft, update, { atUtcHour: Number(e.target.value) })}
          >
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {`${String(h).padStart(2, "0")}:00`}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Sources
        draft={draft}
        update={update}
        label={DCA_COPY.inputs.sources}
        hint={DCA_COPY.inputs.sourcesHint}
      />
    </div>
  );
}

function Multiple({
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
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="number"
        step={0.1}
        min={min}
        max={max}
        inputMode="decimal"
        className="w-24 rounded-16 border border-surface3 bg-surface1 px-4 py-3 text-body-1 text-neutral1 tabular-nums outline-none focus:border-accent1"
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n * 100) / 100);
        }}
      />
      <span className="text-body-2 text-neutral2">×</span>
    </div>
  );
}

export function DcaLimitsStep({ draft, update }: { draft: AgentDraft; update: Update }) {
  const dca = draft.dca as Dca;
  const ids = { lo: useId(), hi: useId(), floor: useId() };
  const lo = dca.baseUsd * dca.minMul;
  const hi = dca.baseUsd * dca.maxMul;
  const clamp = (x: number) => Math.min(dca.maxMul, Math.max(dca.minMul, x));
  return (
    <div className="flex flex-col gap-6">
      <Field
        label={DCA_COPY.limits.range}
        hint={
          <span className="flex flex-col gap-1">
            <span>{DCA_COPY.limits.rangeHint(formatUsd(lo), formatUsd(hi))}</span>
            <Enforcer who={["contract", "gate"]} />
          </span>
        }
      >
        <div className="flex flex-wrap items-end gap-4">
          <label htmlFor={ids.lo} className="flex flex-col gap-1 text-body-3 text-neutral2">
            {DCA_COPY.limits.smallest}
            <Multiple
              id={ids.lo}
              value={dca.minMul}
              min={0.1}
              max={1}
              onChange={(v) => setDca(draft, update, { minMul: v })}
            />
          </label>
          <label htmlFor={ids.hi} className="flex flex-col gap-1 text-body-3 text-neutral2">
            {DCA_COPY.limits.largest}
            <Multiple
              id={ids.hi}
              value={dca.maxMul}
              min={1}
              max={4}
              onChange={(v) => setDca(draft, update, { maxMul: v })}
            />
          </label>
        </div>
      </Field>
      <Field
        label={DCA_COPY.limits.floor}
        htmlFor={ids.floor}
        hint={
          <span className="flex flex-col gap-1">
            <span className={dca.floorUsd > hi ? "text-warning-ink" : undefined}>
              {dca.floorUsd > hi ? DCA_COPY.limits.floorOver : DCA_COPY.limits.floorHint}
            </span>
            <Enforcer who={["gate"]} />
          </span>
        }
      >
        <MoneyInput
          id={ids.floor}
          value={dca.floorUsd}
          max={100}
          onChange={(v) => setDca(draft, update, { floorUsd: v })}
        />
      </Field>
      <section aria-label={DCA_COPY.limits.rule} className="flex flex-col gap-2 rounded-16 bg-surface2 p-4">
        <h3 className="text-body-2 text-neutral1">{DCA_COPY.limits.rule}</h3>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-body-3 text-neutral1 tabular-nums">
          {DCA_COPY.limits
            .ruleLines(
              formatUsd(dca.baseUsd * clamp(1)),
              formatUsd(dca.baseUsd * clamp(1.24)),
              formatUsd(dca.baseUsd * clamp(1 - SMART_DCA.slope * 0.09)),
              fmt.mul(dca.minMul),
            )
            .map((line) => (
              <li key={line}>{line}</li>
            ))}
        </ul>
      </section>
    </div>
  );
}

function useJobAllowance(net: Network, ownerId: string | null, spender: EntityId | null) {
  return useQuery({
    queryKey: ["job-allowance", net, ownerId, spender],
    queryFn: () => readUsdcAllowance(net, ownerId as EntityId, spender as EntityId),
    enabled: ownerId !== null && spender !== null,
    staleTime: 15_000,
  });
}

export function Receipt({
  rows,
  can,
  never,
}: {
  rows: [string, React.ReactNode][];
  can: readonly string[];
  never: readonly string[];
}) {
  return (
    <section aria-label={CREATE.budget.receipt} className="flex flex-col gap-3 rounded-16 bg-surface2 p-4">
      <h3 className="text-body-2 text-neutral1">{CREATE.budget.receipt}</h3>
      <dl className="grid gap-2 text-body-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        {rows.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-neutral2">{term}</dt>
            <dd className="text-neutral1">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <span className="text-body-3 text-success">{CREATE.budget.can}</span>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-body-3 text-neutral1">
            {can.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-body-3 text-critical">{CREATE.budget.never}</span>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-body-3 text-neutral1">
            {never.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function raises(nowUnits: bigint | undefined, addUsd: number): string | null {
  if (nowUnits === undefined) return null;
  const now = Number(nowUnits) / 1e6;
  return CREATE.budget.raises(formatUsd(now), formatUsd(now + addUsd));
}

export function DcaBudgetStep({
  net,
  draft,
  update,
  ownerId,
}: {
  net: Network;
  draft: AgentDraft;
  update: Update;
  ownerId: string | null;
}) {
  const id = useId();
  const jobs = JOBS[net];
  const allowance = useJobAllowance(net, ownerId, jobs?.DcaScheduler.id ?? null);
  const limits = draft.limits;
  const dca = draft.dca as Dca;
  const deposit = jobs ? dcaDepositTinybars(net) : BigInt(0);
  const reserve = jobs ? deposit / BigInt(SMART_DCA.backstopRuns) : BigInt(0);
  const more = raises(allowance.data, limits.budgetUsd);
  return (
    <div className="flex flex-col gap-6">
      <Field
        label={DCA_COPY.budget.total}
        htmlFor={id}
        hint={
          <span className="flex flex-col gap-1">
            <span>{DCA_COPY.budget.totalHint}</span>
            <Enforcer who={["contract", "hedera"]} />
          </span>
        }
      >
        <MoneyInput
          id={id}
          value={limits.budgetUsd}
          max={10_000}
          onChange={(v) => update({ limits: { ...limits, budgetUsd: v } })}
        />
      </Field>
      <Receipt
        rows={[
          [CREATE.budget.spender, `${DCA_COPY.budget.spender} · ${jobs?.DcaScheduler.id ?? ""}`],
          [
            CREATE.budget.token,
            <>
              USDC · {formatUsd(limits.budgetUsd)}
              {more ? <span className="block text-body-4 text-neutral2">{more}</span> : null}
            </>,
          ],
          [
            CREATE.budget.limits,
            `${formatUsd(dca.baseUsd)} ${DCA_COPY.inputs.periods[dca.period]?.toLowerCase()} · ${fmt.mul(dca.minMul)}–${fmt.mul(dca.maxMul)}`,
          ],
          [DCA_COPY.budget.deposit, DCA_COPY.budget.depositValue(hbar(deposit), hbar(reserve))],
          [DCA_COPY.budget.open, DCA_COPY.budget.openValue],
        ]}
        can={DCA_COPY.budget.canItems}
        never={DCA_COPY.budget.neverItems}
      />
      <p className="text-body-3 text-neutral2">{DCA_COPY.budget.backstop}</p>
    </div>
  );
}

// ── Order manager ─────────────────────────────────────────────────────────────────────────────────────────────

function Distance({ id, value, onChange }: { id: string; value: number; onChange: (bps: number) => void }) {
  return (
    <input
      id={id}
      type="range"
      min={ORDER_MANAGER.minDistanceBps}
      max={ORDER_MANAGER.maxDistanceBps}
      step={25}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[var(--accent1)]"
    />
  );
}

export function OrdersInputsStep({
  net,
  draft,
  update,
}: {
  net: Network;
  draft: AgentDraft;
  update: Update;
}) {
  const orders = draft.orders as Orders;
  const ids = { buy: useId(), sell: useId(), move: useId() };
  const price = hbarPrice(net, useLive(net));
  const at = (bps: number, side: "buy" | "sell") =>
    price ? px5(side === "buy" ? price * (1 - bps / 10_000) : price * (1 + bps / 10_000)) : "—";
  return (
    <div className="flex flex-col gap-6">
      <Field label={ORDERS_COPY.inputs.sides}>
        <div className="flex flex-wrap gap-2">
          {(["buy", "sell"] as const).map((side) => (
            <Toggle
              key={side}
              on={orders.sides.includes(side)}
              onChange={(on) => setOrders(draft, update, { sides: toggled(orders.sides, side, on) })}
            >
              {ORDERS_COPY.inputs.side[side]}
            </Toggle>
          ))}
        </div>
      </Field>
      {orders.sides.includes("buy") ? (
        <Field
          label={ORDERS_COPY.inputs.buyBelow}
          htmlFor={ids.buy}
          hint={ORDERS_COPY.inputs.distance(orders.buyBelowBps, at(orders.buyBelowBps, "buy"))}
        >
          <Distance
            id={ids.buy}
            value={orders.buyBelowBps}
            onChange={(v) => setOrders(draft, update, { buyBelowBps: v })}
          />
        </Field>
      ) : null}
      {orders.sides.includes("sell") ? (
        <Field
          label={ORDERS_COPY.inputs.sellAbove}
          htmlFor={ids.sell}
          hint={ORDERS_COPY.inputs.distance(orders.sellAboveBps, at(orders.sellAboveBps, "sell"))}
        >
          <Distance
            id={ids.sell}
            value={orders.sellAboveBps}
            onChange={(v) => setOrders(draft, update, { sellAboveBps: v })}
          />
        </Field>
      ) : null}
      <Field
        label={ORDERS_COPY.inputs.moveAfter}
        htmlFor={ids.move}
        hint={ORDERS_COPY.inputs.moveAfterHint(orders.moveAfterBps)}
      >
        <input
          id={ids.move}
          type="range"
          min={50}
          max={2_000}
          step={25}
          value={orders.moveAfterBps}
          onChange={(e) => setOrders(draft, update, { moveAfterBps: Number(e.target.value) })}
          className="w-full accent-[var(--accent1)]"
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-body-2 text-neutral1">{ORDERS_COPY.inputs.venue}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={orders.venue === "order_vault"}
            onClick={() => setOrders(draft, update, { venue: "order_vault" })}
            className={cn(
              "flex items-start gap-3 rounded-16 border p-3 text-left",
              orders.venue === "order_vault"
                ? "border-accent1 bg-accent2"
                : "border-surface3 hover:bg-surface1-hovered",
            )}
          >
            <Mark size={24} className="mt-0.5 shrink-0" />
            <span className="flex flex-col gap-1">
              <span className="text-body-2 text-neutral1">{ORDERS_COPY.inputs.vault}</span>
              <span className="text-body-4 text-neutral2">{ORDERS_COPY.inputs.vaultLine}</span>
            </span>
          </button>
          <div
            aria-disabled
            className="flex cursor-not-allowed items-start gap-3 rounded-16 border border-surface3 p-3 opacity-60"
          >
            <Image src="/logos/saucerswap.svg" alt="" width={24} height={24} className="mt-0.5 shrink-0" />
            <span className="flex flex-col gap-1">
              <span className="text-body-2 text-neutral1">{ORDERS_COPY.inputs.saucer}</span>
              <span className="text-body-4 text-neutral2">{ORDERS_COPY.inputs.saucerOff[net]}</span>
            </span>
          </div>
        </div>
      </fieldset>
      <Sources
        draft={draft}
        update={update}
        label={ORDERS_COPY.inputs.sources}
        hint={ORDERS_COPY.inputs.sourcesHint}
      />
    </div>
  );
}

export function OrdersLimitsStep({ draft, update }: { draft: AgentDraft; update: Update }) {
  const orders = draft.orders as Orders;
  const limits = draft.limits;
  const id = useId();
  const today = utcDay();
  const expiry = limits.expiresDay === 0 ? "never" : limits.expiresDay - today <= 8 ? "week" : "month";
  return (
    <div className="flex flex-col gap-6">
      <Field
        label={ORDERS_COPY.limits.size}
        htmlFor={id}
        hint={
          <span className="flex flex-col gap-1">
            <span>{ORDERS_COPY.limits.sizeHint}</span>
            <Enforcer who={["contract"]} />
          </span>
        }
      >
        <MoneyInput
          id={id}
          value={orders.sizeUsd}
          max={100}
          onChange={(v) => setOrders(draft, update, { sizeUsd: v })}
        />
      </Field>
      <Field label={ORDERS_COPY.limits.open}>
        <p className="text-body-2 text-neutral1">{ORDERS_COPY.limits.openValue}</p>
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-body-2 text-neutral1">{ORDERS_COPY.limits.ends}</legend>
        <div className="flex flex-wrap gap-2">
          {(["never", "week", "month"] as const).map((e) => (
            <Toggle
              key={e}
              on={expiry === e}
              onChange={() =>
                update({
                  limits: { ...limits, expiresDay: e === "never" ? 0 : today + (e === "week" ? 7 : 30) },
                })
              }
            >
              {CREATE.limits.expiries[e]}
            </Toggle>
          ))}
        </div>
        <span className="text-body-4 text-neutral2">
          <Enforcer who={["contract"]} />
        </span>
      </fieldset>
    </div>
  );
}

export function OrdersBudgetStep({
  net,
  draft,
  update,
  ownerId,
}: {
  net: Network;
  draft: AgentDraft;
  update: Update;
  ownerId: string | null;
}) {
  const ids = { usdc: useId(), hbar: useId() };
  const jobs = JOBS[net];
  const orders = draft.orders as Orders;
  const limits = draft.limits;
  const allowance = useJobAllowance(net, ownerId, jobs?.OrderVault.id ?? null);
  const buys = orders.sides.includes("buy");
  const sells = orders.sides.includes("sell");
  const more = raises(allowance.data, limits.budgetUsd);
  const ends =
    limits.expiresDay === 0
      ? CREATE.limits.expiries.never.toLowerCase()
      : `until ${new Date(limits.expiresDay * 86_400_000).toISOString().slice(0, 10)}`;
  return (
    <div className="flex flex-col gap-6">
      {buys ? (
        <Field
          label={ORDERS_COPY.budget.usdc}
          htmlFor={ids.usdc}
          hint={
            <span className="flex flex-col gap-1">
              <span>{ORDERS_COPY.budget.usdcHint}</span>
              <Enforcer who={["hedera"]} />
            </span>
          }
        >
          <MoneyInput
            id={ids.usdc}
            value={limits.budgetUsd}
            max={10_000}
            onChange={(v) => update({ limits: { ...limits, budgetUsd: v } })}
          />
        </Field>
      ) : null}
      {sells ? (
        <Field label={ORDERS_COPY.budget.hbar} htmlFor={ids.hbar} hint={ORDERS_COPY.budget.hbarHint}>
          <div className="flex items-center rounded-16 border border-surface3 bg-surface1 px-4 focus-within:border-accent1">
            <input
              id={ids.hbar}
              inputMode="decimal"
              className="w-full bg-transparent py-3 text-body-1 text-neutral1 tabular-nums outline-none"
              value={orders.hbarForSells}
              onChange={(e) => {
                const n = Number(e.target.value.replace(/[^0-9.]/g, ""));
                if (Number.isFinite(n) && n >= 0)
                  setOrders(draft, update, { hbarForSells: Math.min(n, 100_000) });
              }}
            />
            <span className="text-body-2 text-neutral2">HBAR</span>
          </div>
        </Field>
      ) : null}
      <Receipt
        rows={[
          [CREATE.budget.spender, `${ORDERS_COPY.budget.spender} · ${jobs?.OrderVault.id ?? ""}`],
          ...(buys
            ? ([
                [
                  CREATE.budget.token,
                  <>
                    USDC · {formatUsd(limits.budgetUsd)}
                    {more ? <span className="block text-body-4 text-neutral2">{more}</span> : null}
                  </>,
                ],
              ] as [string, React.ReactNode][])
            : []),
          [ORDERS_COPY.budget.grant, ORDERS_COPY.budget.grantValue(formatUsd(orders.sizeUsd), ends)],
          ...(sells
            ? ([[ORDERS_COPY.budget.hbar, ORDERS_COPY.budget.hbarValue(String(orders.hbarForSells))]] as [
                string,
                React.ReactNode,
              ][])
            : []),
          [CREATE.budget.fees, CREATE.budget.feesValue(AGENT_FLOAT.startHbar)],
        ]}
        can={ORDERS_COPY.budget.canItems}
        never={ORDERS_COPY.budget.neverItems}
      />
    </div>
  );
}

// ── Test read ─────────────────────────────────────────────────────────────────────────────────────────────────

interface JobReadCommon {
  atMs: number;
  prices: { poolPrice: number; oraclePrice: number; gapBps: number };
  stats: {
    average: number;
    averageDays: number;
    move1hBps: number;
    move24hBps: number;
    vol24h: number;
    volWindow: number;
  };
  headlines: { id: string; source: string; title: string; link: string; publishedMs: number }[];
  maxGapBps: number;
  usage: { model: string; costUsd: number };
}

export type JobTestRead =
  | (JobReadCommon & {
      job: "smart_dca";
      proposal: {
        action: "buy" | "skip";
        mul: number;
        usd: number;
        offAveragePct: number;
        volatility: string;
        why: string;
        checks: { name: string; limit: string; value: string; pass: boolean }[];
      };
      verdict: { action: "buy" | "skip"; multiple: number; why: string };
      sized: { mul: number; usd: number };
    })
  | (JobReadCommon & {
      job: "order_manager";
      intents: {
        kind: "place" | "move" | "cancel";
        side: "buy" | "sell";
        limit?: number;
        sizeUsd?: number;
        why: string;
      }[];
      verdict: { go: boolean; widenBps: number; why: string };
    });

export function JobTestResult({ result, costUsd }: { result: JobTestRead; costUsd: number | null }) {
  const p = result.prices;
  const gapOk = p.gapBps <= result.maxGapBps;
  const tone = (good: boolean) => (good ? "bg-success-secondary text-success" : "bg-surface3 text-neutral1");
  return (
    <div className="flex flex-col gap-4 rounded-16 border border-surface3 p-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-body-2 text-neutral1">{CREATE.test.would}</h3>
          {result.job === "smart_dca" ? (
            <span
              className={cn("rounded-8 px-1.5 py-0.5 text-button-4", tone(result.verdict.action === "buy"))}
            >
              {DCA_COPY.test.outcome[result.verdict.action]}
            </span>
          ) : (
            <span className={cn("rounded-8 px-1.5 py-0.5 text-button-4", tone(result.verdict.go))}>
              {ORDERS_COPY.test.outcome[result.verdict.go ? "go" : "hold"]}
            </span>
          )}
        </div>
        {result.job === "smart_dca" ? (
          <>
            <p className="text-body-1 text-neutral1">
              {result.verdict.action === "buy"
                ? DCA_COPY.test.buy(formatUsd(result.sized.usd), fmt.mul(result.sized.mul))
                : DCA_COPY.test.skip}
            </p>
            <p className="text-body-3 text-neutral2">{result.verdict.why}</p>
            <p className="text-body-4 text-neutral2">
              {DCA_COPY.test.rule(
                result.proposal.action,
                fmt.mul(result.proposal.mul),
                formatUsd(result.proposal.usd),
              )}{" "}
              · {result.proposal.why}
            </p>
          </>
        ) : (
          <>
            {result.verdict.go ? (
              <ul className="flex flex-col gap-1 text-body-1 text-neutral1 tabular-nums">
                {result.intents.map((i) => (
                  <li key={`${i.kind}-${i.side}`}>
                    {i.kind === "place" && i.limit !== undefined
                      ? ORDERS_COPY.test.place(
                          i.side,
                          formatUsd(i.sizeUsd ?? 0),
                          px5(i.limit),
                          fmt.pct(Math.round((Math.abs(i.limit - p.oraclePrice) / p.oraclePrice) * 10_000)),
                        )
                      : i.why}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-1 text-neutral1">{ORDERS_COPY.test.hold}</p>
            )}
            <p className="text-body-3 text-neutral2">{result.verdict.why}</p>
            {result.verdict.widenBps > 0 ? (
              <p className="text-body-4 text-neutral2">{ORDERS_COPY.test.widened(result.verdict.widenBps)}</p>
            ) : null}
          </>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-body-2 text-neutral1">{CREATE.test.saw}</h3>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-body-3 tabular-nums text-neutral1">
          <li>Chainlink {px5(p.oraclePrice)}</li>
          <li>Pool {px5(p.poolPrice)}</li>
          <li className={gapOk ? undefined : "text-critical"}>
            {fmt.pct(p.gapBps)} apart (≤ {fmt.pct(result.maxGapBps)})
          </li>
          <li>
            {result.stats.averageDays}-day average {px5(result.stats.average)}
          </li>
          <li className={result.stats.move24hBps >= 0 ? "text-success" : "text-critical"}>
            {(result.stats.move24hBps / 100).toFixed(2)}% 24h
          </li>
        </ul>
        {result.headlines.length === 0 ? (
          <p className="text-body-3 text-neutral2">{CREATE.test.noHeadlines}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-body-3">
            {result.headlines.slice(0, 6).map((h) => (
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
        )}
      </div>
      {result.job === "smart_dca" ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-body-2 text-neutral1">{CREATE.test.checks}</h3>
          <ul className="flex flex-col gap-1 rounded-12 bg-surface2 p-3 text-body-4">
            {result.proposal.checks.map((c) => (
              <li key={c.name} className="flex flex-wrap justify-between gap-x-3 tabular-nums">
                <span className="text-neutral2">
                  {c.name} · {ENFORCER.gate}
                </span>
                <span className={c.pass ? "text-neutral1" : "text-critical"}>
                  {c.value} <span className="text-neutral2">({c.limit})</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-body-4 text-neutral2">
        {CREATE.test.cost(`$${(costUsd ?? result.usage.costUsd).toFixed(4)}`, result.usage.model)}
      </p>
    </div>
  );
}
