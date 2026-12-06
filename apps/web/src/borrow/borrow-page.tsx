"use client";

import { BORROW_RULES, type Network } from "@kakehiki/core";
import { agentFaceDataUri } from "@kakehiki/core/faces";
import { HandCoins, Landmark, Minus, Plus, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import { pictureUrl } from "@/agents/api";
import { useClock } from "@/clock/use-clock";
import { BORROW_COPY, BORROW_FMT } from "@/copy/borrow";
import { GUARDIAN_COPY as G } from "@/copy/jobs";
import { shortAddress } from "@/format";
import { Amount } from "@/kit/amount";
import { Button, ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { RetryNote, RowsSkeleton } from "@/kit/states";
import { TokenLogo } from "@/kit/token-logo";
import { useNow } from "@/live/clock";
import { useDeviceSettings } from "@/settings/store";
import { useShell } from "@/shell/shell-state";
import { type ActiveAccount, useAccountSnapshot, useConnections } from "@/wallet/active-account";
import { hashscanContract, hashscanTx } from "@/wallet/sign";
import { type BorrowView, useBorrow } from "./api";
import { BorrowModal } from "./borrow-modal";
import { type BorrowMode, bandOf, barPosition, exampleOf } from "./model";
import { RevokeGuard } from "./revoke-guard";

const C = BORROW_COPY;
const F = BORROW_FMT;

/** The address Morpho knows the active account by: its EVM alias, or its account's long-zero address. */
export function ownerOf(account: ActiveAccount | null): Hex | null {
  if (!account) return null;
  if (account.evmAddress) return account.evmAddress;
  if (!account.accountId) return null;
  const num = BigInt(account.accountId.split(".")[2] ?? "0");
  return `0x${num.toString(16).padStart(40, "0")}` as Hex;
}

/**
 * The Borrow place (surfaces/web.md §Borrow): the market's facts, the active account's position as a card with its
 * health bar and liquidation price, its guardian or "Protect it", and the position's history; each action opens one
 * modal with the health preview and the signatures it needs.
 */
export function BorrowPlace() {
  const { network } = useDeviceSettings();
  const { active, restoring } = useConnections();
  const mine = ownerOf(active);
  const asked = useSearchParams().get("owner");
  const viewing =
    asked && /^0x[0-9a-fA-F]{40}$/.test(asked) && asked.toLowerCase() !== mine?.toLowerCase()
      ? (asked as Hex)
      : null;
  const owner = viewing ?? mine;
  const view = useBorrow(network, owner);
  const snapshot = useAccountSnapshot(active);
  const [mode, setMode] = useState<BorrowMode | null>(null);
  const seed = useVoiceSeed(view.data, active !== null, setMode);

  const data = view.data;
  const viewed = viewing
    ? data?.positions.find((p) => p.owner.toLowerCase() === viewing.toLowerCase())
    : null;
  const position =
    data?.position && (data.position.collateralHbar > 0 || data.position.debtUsd > 0) ? data.position : null;
  const freeHbar = snapshot.data
    ? Math.max(0, Number(snapshot.data.tinybars) / 1e8 - BORROW_RULES.keepHbar)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-heading-2 text-neutral1">{C.heading}</h1>
        <p className="max-w-[640px] text-body-2 text-neutral2">{C.sub}</p>
      </header>
      {view.isError && !data ? (
        <RetryNote text={C.readFailed} onRetry={() => void view.refetch()} />
      ) : !data ? (
        <RowsSkeleton label={C.title} count={4} />
      ) : !data.market ? (
        <section className="rounded-20 border border-surface3 p-5 text-body-2 text-neutral2">
          {C.empty.noMarket}
        </section>
      ) : (
        <>
          <MarketFacts view={data} />
          {viewing ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-16 bg-surface2 px-4 py-3 text-body-3">
              <span className="text-neutral1">
                {C.viewing.line(viewed?.house ? C.positions.house : shortAddress(viewing))}
              </span>
              <Link href="/borrow" className="text-accent1-ink hover:underline">
                {mine ? C.viewing.back : C.viewing.openOwn}
              </Link>
            </div>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            {position ? (
              <PositionCard
                view={data}
                onAction={viewing ? null : setMode}
                who={viewing ? (viewed?.house ? C.positions.house : shortAddress(viewing)) : null}
              />
            ) : viewing ? (
              <section className="rounded-20 border border-surface3 p-5 text-body-2 text-neutral2">
                {C.viewing.none}
              </section>
            ) : (
              <EmptyCard
                view={data}
                freeHbar={freeHbar}
                connected={active !== null}
                restoring={restoring}
                onOpen={() => setMode("open")}
              />
            )}
            <div className="flex flex-col gap-4">
              <GuardianCard
                view={data}
                network={network}
                hasDebt={(position?.debtUsd ?? 0) > 0}
                readOnly={viewing !== null}
              />
              <ContractsCard view={data} network={network} />
            </div>
          </div>
          {owner ? <History view={data} network={network} owner={owner} mine={viewing === null} /> : null}
          <Positions view={data} owner={owner} />
        </>
      )}
      {mode && data?.market && active ? (
        <BorrowModal
          mode={mode}
          onClose={() => setMode(null)}
          view={data}
          account={active}
          network={network}
          snapshot={snapshot.data ?? null}
          seed={seed}
        />
      ) : null}
    </div>
  );
}

function MarketFacts({ view }: { view: BorrowView }) {
  const m = view.market;
  if (!m) return null;
  const facts = [
    {
      label: C.facts.available,
      value: F.usd(m.liquidityUsd),
      hint: C.facts.lent(m.supplyUsd, Math.max(0, m.supplyUsd - m.liquidityUsd)),
    },
    { label: C.facts.rate, value: F.pct(m.borrowApr), hint: C.facts.supplyApr(F.pct(m.supplyApr)) },
    { label: C.facts.max, value: C.facts.maxValue(m.lltv), hint: "LLTV" },
    { label: C.facts.price, value: F.price(m.usdPerHbar), hint: C.facts.priceHint },
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-20 border border-surface3 bg-surface3 md:grid-cols-4">
      {facts.map((fact) => (
        <div key={fact.label} className="flex flex-col gap-1 bg-surface1 p-4">
          <dt className="text-body-3 text-neutral2">{fact.label}</dt>
          <dd className="text-subheading-1 text-neutral1 tabular-nums">{fact.value}</dd>
          <dd className="truncate text-body-4 text-neutral2">{fact.hint}</dd>
        </div>
      ))}
    </dl>
  );
}

const BAND_TONE = {
  calm: "text-success",
  watch: "text-warning-ink",
  risk: "text-critical",
  liquidatable: "text-critical",
  none: "text-neutral2",
} as const;

/** The health bar in its four bands (0.8–2.0), with a marker where this position sits. */
export function HealthBar({
  health,
  marks = [],
}: {
  health: number | null;
  /** Lines at chosen healths (a guardian's trigger and target), each with its words under the bar. */
  marks?: { at: number; label: string }[];
}) {
  const at = barPosition(health);
  // Band edges on the 0.8–2.0 scale: 1.0, 1.2, 1.5.
  const segments = [
    { width: (1.0 - 0.8) / 1.2, className: "bg-critical" },
    { width: (1.2 - 1.0) / 1.2, className: "bg-critical/55" },
    { width: (1.5 - 1.2) / 1.2, className: "bg-warning" },
    { width: (2.0 - 1.5) / 1.2, className: "bg-success" },
  ];
  return (
    <div className="relative pt-2">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        {segments.map((s) => (
          <span
            key={s.className}
            className={cn("h-full", s.className)}
            style={{ width: `${s.width * 100}%` }}
          />
        ))}
      </div>
      <span
        aria-hidden
        className="absolute top-0.5 h-5 w-2.5 -translate-x-1/2 rounded-full border-2 border-surface1 bg-neutral1"
        style={{ left: `${at * 100}%` }}
      />
      {marks.length ? (
        <div className="relative mt-1 h-4">
          {[...marks]
            .sort((a, b) => a.at - b.at)
            .map((m, i, all) => (
              <span
                key={m.label}
                className={cn(
                  "absolute top-0 whitespace-nowrap text-body-4 text-neutral2 tabular-nums",
                  all.length > 1 && i === 0
                    ? "-translate-x-full border-r border-neutral2 pr-1"
                    : "border-l border-neutral2 pl-1",
                )}
                style={{ left: `${barPosition(m.at) * 100}%` }}
              >
                {m.label}
              </span>
            ))}
        </div>
      ) : null}
    </div>
  );
}

export function PositionCard({
  view,
  onAction,
  who = null,
}: {
  view: BorrowView;
  onAction: ((mode: BorrowMode) => void) | null;
  /** Whose loan this is when it isn't the viewer's ("House"); null reads "You owe". */
  who?: string | null;
}) {
  const position = view.position;
  const market = view.market;
  if (!position || !market) return null;
  const band = bandOf(position.health);
  const worth = position.collateralHbar * position.usdPerHbar;
  const drop = position.liquidationPrice ? 1 - position.liquidationPrice / position.usdPerHbar : 0;
  // With a live guard, the room to borrow stops at its trigger: borrowing past it would spend the guard's budget at once.
  const guard = view.guard;
  const guarded = guard !== null && (guard.untilS === 0 || guard.untilS * 1000 > Date.now());
  const floorHealth = guarded
    ? Math.max(guard.trigger, BORROW_RULES.minOpenHealth)
    : BORROW_RULES.minOpenHealth;
  const room = Math.max(0, (worth * market.lltv) / floorHealth - position.debtUsd);
  const owe = who ? C.position.owes(who) : C.position.owe;
  return (
    <section className="flex flex-col gap-5 rounded-20 border border-surface3 p-5" aria-label={owe}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-body-3 text-neutral2">{owe}</span>
          <span className="flex items-center gap-2 text-heading-2 text-neutral1">
            <TokenLogo symbol="USDC" className="size-7" />
            <Amount value={position.debtUsd > 0 ? F.usd(position.debtUsd) : "$0.00"} />
          </span>
          <span className="text-body-3 text-neutral2">
            {position.debtUsd > 0 ? C.position.interest(F.pct(market.borrowApr)) : C.position.noDebt}
          </span>
        </div>
        {onAction ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="branded" size="medium" onClick={() => onAction("borrow")}>
              <HandCoins /> {C.actions.borrow}
            </Button>
            <Button
              variant="default"
              emphasis="secondary"
              size="medium"
              onClick={() => onAction("repay")}
              disabled={position.debtUsd <= 0}
            >
              {C.actions.repay}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-body-2 text-neutral1">
            {C.position.health}{" "}
            <span className={cn("text-subheading-1 tabular-nums", BAND_TONE[band])}>
              {F.health(position.health)}
            </span>
          </span>
          {band !== "none" ? (
            <span className={cn("text-body-3", BAND_TONE[band])}>{C.position.bands[band]}</span>
          ) : null}
        </div>
        <HealthBar
          health={position.health}
          marks={
            guarded
              ? [
                  { at: guard.trigger, label: G.inputs.markTrigger(guard.trigger.toFixed(2)) },
                  { at: guard.target, label: G.inputs.markTarget(guard.target.toFixed(2)) },
                ]
              : []
          }
        />
        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-body-4 text-neutral2">
          <LegendDot className="bg-critical" label={C.position.legend.liquidation} />
          <LegendDot className="bg-critical/55" label={C.position.legend.risk} />
          <LegendDot className="bg-warning" label={C.position.legend.watch} />
          <LegendDot className="bg-success" label={C.position.legend.calm} />
        </div>
        {band !== "none" ? <p className="text-body-3 text-neutral2">{C.position.bandLine[band]}</p> : null}
      </div>

      <dl className="grid gap-3 rounded-16 bg-surface2 p-4 sm:grid-cols-3">
        <div className="flex flex-col gap-0.5">
          <dt className="text-body-3 text-neutral2">{C.position.collateral}</dt>
          <dd className="flex items-center gap-1.5 text-body-1 text-neutral1 tabular-nums">
            <TokenLogo symbol="HBAR" className="size-4" /> {F.hbar(position.collateralHbar)}
          </dd>
          <dd className="text-body-4 text-neutral2">{C.position.worth(worth)}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-body-3 text-neutral2">{C.position.liquidation}</dt>
          <dd className="text-body-1 text-neutral1 tabular-nums">
            {position.liquidationPrice ? C.position.liquidationAt(position.liquidationPrice, drop) : "—"}
          </dd>
          <dd className="text-body-4 text-neutral2">{F.price(position.usdPerHbar)} now</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-body-3 text-neutral2">{C.position.canBorrowLabel}</dt>
          <dd className="text-body-1 text-neutral1 tabular-nums">
            {F.usd(Math.min(room, market.liquidityUsd))}
          </dd>
          <dd className="text-body-4 text-neutral2">
            {guarded ? C.position.atTrigger(guard.trigger.toFixed(2)) : C.position.atFloor}
          </dd>
        </div>
      </dl>

      {onAction ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="default" emphasis="tertiary" size="small" onClick={() => onAction("add")}>
            <Plus /> {C.actions.add}
          </Button>
          <Button variant="default" emphasis="tertiary" size="small" onClick={() => onAction("withdraw")}>
            <Minus /> {C.actions.withdraw}
          </Button>
          <Button variant="default" emphasis="tertiary" size="small" onClick={() => onAction("close")}>
            <X /> {C.actions.close}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2 rounded-full", className)} />
      {label}
    </span>
  );
}

function EmptyCard({
  view,
  freeHbar,
  connected,
  restoring,
  onOpen,
}: {
  view: BorrowView;
  freeHbar: number | null;
  connected: boolean;
  restoring: boolean;
  onOpen: () => void;
}) {
  const market = view.market;
  const { openPanel } = useShell();
  if (!market) return null;
  const example = exampleOf(freeHbar, market.usdPerHbar, market.lltv);
  return (
    <section className="flex flex-col items-start justify-center gap-4 rounded-20 border border-surface3 p-6">
      <span className="flex size-12 items-center justify-center rounded-full bg-accent2">
        <Landmark className="size-6 text-accent1-ink" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-subheading-1 text-neutral1">{C.empty.title(market.lltv)}</h2>
        <p className="text-body-2 text-neutral2">
          {C.empty.body({ hbar: example.hbar, usd: example.usd, rate: F.pct(market.borrowApr) })}
        </p>
      </div>
      {connected ? (
        <Button variant="branded" size="large" onClick={onOpen}>
          {C.empty.open}
        </Button>
      ) : (
        <Button variant="branded" size="large" loading={restoring} onClick={() => openPanel("main")}>
          {C.empty.connect}
        </Button>
      )}
    </section>
  );
}

export function GuardianCard({
  view,
  network,
  hasDebt,
  readOnly,
}: {
  view: BorrowView;
  network: Network;
  hasDebt: boolean;
  readOnly: boolean;
}) {
  const nowMs = useNow(0);
  const clock = useClock();
  const { guard, guardian, position } = view;
  const live = guard && (guard.untilS === 0 || nowMs === 0 || guard.untilS * 1000 > nowMs);
  return (
    // Voice's "Borrow and its guardian" answer links here.
    <section id="guardian" className="flex scroll-mt-20 flex-col gap-3 rounded-20 border border-surface3 p-5">
      <h2 className="flex items-center gap-2 text-subheading-2 text-neutral1">
        <ShieldCheck className="size-4 text-neutral2" /> {C.guardian.title}
      </h2>
      {guard ? (
        <>
          <div className="flex items-center gap-3">
            <img
              src={guardian ? pictureUrl(guardian) : agentFaceDataUri(guard.agent)}
              alt=""
              className="size-10 rounded-full bg-surface2"
            />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-body-2 text-neutral1">
                {guardian?.name ?? C.guardian.unknownAgent}
              </span>
              <span className={cn("text-body-3", live ? "text-success" : "text-neutral2")}>
                {live ? C.guardian.watching(F.health(position?.health ?? null)) : C.guardian.ended}
              </span>
            </div>
          </div>
          <ul className="flex flex-col gap-1 text-body-3 text-neutral2">
            <li>{C.guardian.terms(guard.trigger.toFixed(2), guard.target.toFixed(2))}</li>
            <li>{C.guardian.budget(F.usd(guard.budgetLeftUsd), F.usd(guard.perActionUsd))}</li>
            {guard.untilS > 0 ? <li>{C.guardian.until(clock.dateTime(guard.untilS * 1000))}</li> : null}
          </ul>
          <div className="flex flex-wrap gap-2">
            {guardian ? (
              <ButtonLink variant="default" emphasis="secondary" size="small" href={`/agents/${guardian.id}`}>
                {C.guardian.open}
              </ButtonLink>
            ) : null}
            {readOnly ? null : <RevokeGuard network={network} />}
          </div>
        </>
      ) : (
        <>
          <p className="text-body-3 text-neutral2">{C.guardian.noneBody}</p>
          {readOnly ? null : hasDebt ? (
            <ButtonLink variant="branded" size="medium" href="/agents/new?kind=liquidation_guardian">
              <ShieldCheck /> {C.guardian.protect}
            </ButtonLink>
          ) : (
            <p className="text-body-4 text-neutral2">{C.guardian.noDebt}</p>
          )}
        </>
      )}
    </section>
  );
}

function ContractsCard({ view, network }: { view: BorrowView; network: Network }) {
  const contracts = view.contracts;
  if (!contracts) return null;
  const rows = [
    { label: C.contracts.morpho, id: contracts.morpho },
    { label: C.contracts.oracle, id: contracts.oracle },
    ...(contracts.guardian ? [{ label: C.contracts.guardian, id: contracts.guardian }] : []),
  ];
  return (
    <section className="flex flex-col gap-2 rounded-20 border border-surface3 p-5">
      <h2 className="text-subheading-2 text-neutral1">{C.contracts.title}</h2>
      <dl className="flex flex-col gap-1.5 text-body-3">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3">
            <dt className="text-neutral2">{row.label}</dt>
            <dd>
              <HashscanLink href={hashscanContract(network, row.id)} quiet>
                {row.id}
              </HashscanLink>
            </dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3">
          <dt className="text-neutral2">{C.contracts.market}</dt>
          <dd className="truncate font-mono text-body-4 text-neutral2" title={contracts.marketId}>
            {contracts.marketId.slice(0, 10)}…{contracts.marketId.slice(-6)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

type HistoryRow = BorrowView["history"][number];

function amountOf(row: HistoryRow): string {
  switch (row.kind) {
    case "collateral-in":
      return `+${F.hbar(row.hbar)}`;
    case "collateral-out":
      return `−${F.hbar(row.hbar)}`;
    case "borrowed":
      return `+${F.usd(row.usd)}`;
    case "repaid":
    case "guardian-repaid":
      return `−${F.usd(row.usd)}`;
    case "guardian-topped-up":
      return `+${F.hbar(row.hbar)}`;
    case "liquidated":
      return C.history.liquidatedLine(row.repaidUsd, row.seizedHbar);
    default:
      return "";
  }
}

export function History({
  view,
  network,
  owner,
  mine,
}: {
  view: BorrowView;
  network: Network;
  owner: Hex;
  mine: boolean;
}) {
  const clock = useClock();
  const rows = view.history;
  const byOf = (row: HistoryRow) => {
    if (row.kind === "guardian-repaid" || row.kind === "guardian-topped-up") return C.history.guardian;
    if (row.kind === "liquidated") return C.history.someone;
    const self = mine ? C.history.you : C.history.owner;
    if (row.kind === "guarded" || row.kind === "guard-revoked") return self;
    return row.by.toLowerCase() === owner.toLowerCase() ? self : C.history.guardian;
  };
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-subheading-1 text-neutral1">{C.history.title}</h2>
      {rows.length === 0 ? (
        <p className="rounded-20 border border-surface3 p-5 text-body-3 text-neutral2">{C.history.empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-20 border border-surface3">
          <table className="w-full min-w-[560px] text-left text-body-3">
            <thead className="text-neutral2">
              <tr className="border-b border-surface3">
                <th className="px-4 py-3 font-normal">{C.history.columns.when}</th>
                <th className="px-4 py-3 font-normal">{C.history.columns.what}</th>
                <th className="px-4 py-3 text-right font-normal">{C.history.columns.amount}</th>
                <th className="px-4 py-3 font-normal">{C.history.columns.by}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.txHash}-${row.kind}`} className="border-b border-surface3 last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-neutral2">
                    <HashscanLink href={hashscanTx(network, row.txHash)} quiet>
                      {clock.dateTime(row.atMs)}
                    </HashscanLink>
                  </td>
                  <td className="px-4 py-3 text-neutral1">
                    {C.history.kinds[row.kind] ?? row.kind}
                    {"healthBefore" in row ? (
                      <span className="block text-body-4 text-neutral2">
                        {C.history.healthMove(row.healthBefore, row.healthAfter)}
                      </span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-neutral1 tabular-nums">
                    {amountOf(row)}
                  </td>
                  <td className="px-4 py-3 text-neutral2">
                    {byOf(row)}
                    {"decision" in row && row.decision && view.guardian ? (
                      <Link
                        href={`/agents/${view.guardian.id}/decisions/${row.decision.n}`}
                        className="ml-2 text-accent1-ink hover:underline"
                      >
                        {C.history.why}
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Every open position on the market, riskiest first: anyone can open one to see its health and its guardian. */
function Positions({ view, owner }: { view: BorrowView; owner: Hex | null }) {
  const rows = view.positions;
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-subheading-1 text-neutral1">{C.positions.title}</h2>
        <p className="text-body-3 text-neutral2">{C.positions.sub}</p>
      </div>
      <div className="overflow-x-auto rounded-20 border border-surface3">
        <table className="w-full min-w-[640px] text-left text-body-3">
          <thead className="text-neutral2">
            <tr className="border-b border-surface3">
              <th className="px-4 py-3 font-normal">{C.positions.columns.who}</th>
              <th className="px-4 py-3 text-right font-normal">{C.positions.columns.collateral}</th>
              <th className="px-4 py-3 text-right font-normal">{C.positions.columns.debt}</th>
              <th className="px-4 py-3 text-right font-normal">{C.positions.columns.health}</th>
              <th className="px-4 py-3 text-right font-normal">{C.positions.columns.liquidation}</th>
              <th className="px-4 py-3 font-normal">{C.positions.columns.guardian}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const band = bandOf(row.position.health);
              const current = owner?.toLowerCase() === row.owner.toLowerCase();
              return (
                <tr
                  key={row.owner}
                  className={cn("border-b border-surface3 last:border-0", current && "bg-surface2")}
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/borrow?owner=${row.owner}`}
                      className="text-neutral1 hover:text-accent1-ink hover:underline"
                    >
                      {row.house ? C.positions.house : shortAddress(row.owner)}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-right text-neutral1 tabular-nums">
                    {F.hbar(row.position.collateralHbar)}
                  </td>
                  <td className="px-4 py-3 text-right text-neutral1 tabular-nums">
                    {F.usd(row.position.debtUsd)}
                  </td>
                  <td className={cn("px-4 py-3 text-right tabular-nums", BAND_TONE[band])}>
                    {row.position.debtUsd > 0 ? F.health(row.position.health) : C.positions.noDebt}
                  </td>
                  <td className="px-4 py-3 text-right text-neutral2 tabular-nums">
                    {row.position.liquidationPrice ? F.price(row.position.liquidationPrice) : "—"}
                  </td>
                  <td className="px-4 py-3">
                    {row.guardian ? (
                      <Link
                        href={`/agents/${row.guardian.id}`}
                        className="inline-flex items-center gap-2 hover:underline"
                      >
                        <img
                          src={pictureUrl(row.guardian)}
                          alt=""
                          className="size-5 rounded-full bg-surface2"
                        />
                        <span className="text-neutral1">{row.guardian.name}</span>
                      </Link>
                    ) : row.guard ? (
                      <span className="text-neutral2">{C.positions.guarded}</span>
                    ) : (
                      <span className="text-neutral3">{C.positions.unguarded}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * A voice card's link (`?do=repay&usd=3`, `?do=add&hbar=10`) opens the matching modal once the position has loaded,
 * with the amounts heard filled in for the person to check and sign.
 */
function useVoiceSeed(
  data: BorrowView | undefined,
  connected: boolean,
  open: (mode: BorrowMode) => void,
): { usd: number | null; hbar: number | null; all: boolean; edit: boolean } | null {
  const params = useSearchParams();
  const action = params.get("do");
  const [seed] = useState(() => {
    if (action !== "repay" && action !== "add") return null;
    const num = (key: string) => {
      const n = Number(params.get(key));
      return Number.isFinite(n) && n > 0 && n < 1e7 ? n : null;
    };
    return {
      mode: action as BorrowMode,
      usd: num("usd"),
      hbar: num("hbar"),
      all: params.get("all") === "true",
      edit: params.get("edit") === "1",
    };
  });
  const opened = useRef(false);
  const hasPosition = !!data?.position && (data.position.collateralHbar > 0 || data.position.debtUsd > 0);
  useEffect(() => {
    if (!seed || opened.current || !connected || !data?.market || !hasPosition) return;
    opened.current = true;
    open(seed.mode);
  }, [seed, connected, data, hasPosition, open]);
  return seed;
}
