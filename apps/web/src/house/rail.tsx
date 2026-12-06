"use client";

import { ASSETS, currentDeployment, HOUSE_RULES, type Network, type VaultStatus } from "@kakehiki/core";
import type { UseQueryResult } from "@tanstack/react-query";
import { CircleAlert, CircleCheck } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { HOUSE } from "@/copy/web";
import { formatUsd } from "@/format";
import { cn } from "@/kit/cn";
import { CopyButton } from "@/kit/copy-button";
import { HashscanLink } from "@/kit/hashscan-link";
import { RetryNote } from "@/kit/states";
import { AssetLogo } from "@/markets/asset-logo";
import { ValueChart } from "@/portfolio/value-chart";
import type { HouseAgent, HouseAnswer, VaultDeposit } from "@/server/house";
import type { LiveStatus } from "@/server/live-hub";
import type { Board } from "@/server/market";
import { hashscanAccount, hashscanAt, hashscanContract, hashscanTopic } from "@/wallet/sign";
import type { ValuePoint } from "@/wallet/value";
import { dollars, exposureByAsset, limitRows, overLabel } from "./model";

const DAY_MS = 86_400_000;
const CONTRACTS = ["RoundBook", "HouseVault", "PriceGate", "AgentPolicy", "LivePricing"] as const;

/**
 * The House's side panel: its limits in dollars and shares of capital, what it would pay if each side won now, its
 * safety checks in words, its agent's account, topic and float, and its contracts. A two-column grid on tablets, a
 * 340 px rail beside the records from 1280.
 */
export function HouseRail({
  net,
  board,
  status,
  agent,
  agentState,
  held,
  nowMs,
  vaultFailed,
  className,
}: {
  net: Network;
  board: Board | null;
  status: LiveStatus | null;
  agent: HouseAgent | null;
  agentState: UseQueryResult<HouseAnswer>;
  /** The last read that answered, kept while another range fails (`useHeldHouse`). */
  held: HouseAnswer | null;
  nowMs: number;
  /** The vault couldn't be read: the cards that read it step aside (the page says why) rather than load forever. */
  vaultFailed: boolean;
  className?: string;
}) {
  const vault = status?.vault ?? null;
  // While the vault is on its way each card shows its title and rows to come; once it can't be read they step aside.
  const waiting = (title: string, rows: number) =>
    vaultFailed ? null : <CardSkeleton title={title} rows={rows} />;
  return (
    <aside
      aria-label={HOUSE.title}
      className={cn(
        // Two balanced columns from 768 (cards flow down the first, then the second, so a short card leaves no hole
        // beside a tall one), one rail beside the records from 1280.
        "flex flex-col gap-6 lg:block lg:columns-2 lg:gap-6 lg:*:mb-6 lg:*:break-inside-avoid xxl:flex xxl:columns-auto xxl:*:mb-0",
        className,
      )}
    >
      {vault ? <Limits vault={vault} /> : waiting(HOUSE.limits.title, 4)}
      {board && status ? <Exposure board={board} /> : waiting(HOUSE.exposure.title, 3)}
      {status ? (
        <SafetyChecks net={net} status={status} nowMs={nowMs} deposits={held?.deposits ?? null} />
      ) : (
        waiting(HOUSE.checks.title, 5)
      )}
      <AgentCard
        net={net}
        agent={agent}
        history={held}
        dim={agentState.isPlaceholderData}
        failed={agentState.isError && !agent}
        onRetry={() => void agentState.refetch()}
      />
      <Contracts net={net} />
    </aside>
  );
}

function Card({
  title,
  blurb,
  children,
  className,
}: {
  title: string;
  blurb?: string;
  children: ReactNode;
  className?: string;
}) {
  const id = `house-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section
      aria-labelledby={id}
      className={cn("flex min-w-0 flex-col gap-3 rounded-20 border border-surface3 p-4 md:p-5", className)}
    >
      <div>
        <h2 id={id} className="text-subheading-2 text-neutral1">
          {title}
        </h2>
        {blurb ? <p className="text-body-4 text-neutral2">{blurb}</p> : null}
      </div>
      {children}
    </section>
  );
}

function CardSkeleton({ title, rows }: { title: string; rows: number }) {
  return (
    <Card title={title}>
      <div role="status" aria-busy className="flex flex-col">
        <span className="sr-only">{HOUSE.cardLoading(title)}</span>
        {Array.from({ length: rows }, (_, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have nothing else to key on
            key={i}
            className="flex items-center justify-between gap-3 border-t border-surface3 py-3 first:border-t-0"
          >
            <span className="h-3.5 w-28 animate-pulse rounded-8 bg-skeleton" />
            <span className="h-3.5 w-14 animate-pulse rounded-8 bg-skeleton" />
          </div>
        ))}
      </div>
    </Card>
  );
}

function Limits({ vault }: { vault: VaultStatus }) {
  const rows = limitRows(vault);
  const cap = dollars(vault.limits.openRiskCap);
  const used = dollars(vault.openRisk);
  const share = cap > 0 ? Math.min(used / cap, 1) : 0;
  return (
    <Card title={HOUSE.limits.title}>
      <dl className="flex flex-col">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex items-baseline justify-between gap-3 border-t border-surface3 py-2.5 first:border-t-0"
          >
            <dt className="text-body-3 text-neutral2">{HOUSE.limits[row.key]}</dt>
            <dd className="flex flex-col items-end text-right">
              <span className="text-body-2 text-neutral1 tabular-nums">{formatUsd(row.usd)}</span>
              <span className="text-body-4 text-neutral2 tabular-nums">
                {row.share ? HOUSE.limits.ofCapital(row.share) : HOUSE.limits.fixed}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-1.5">
        {/* The line under it says the same in words, so the bar is drawn for the eye only. */}
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-surface3">
          <span
            className={cn("block h-full rounded-full", share >= 0.9 ? "bg-warning" : "bg-neutral1")}
            style={{ width: `${share * 100}%` }}
          />
        </div>
        <p className="text-body-4 text-neutral2 tabular-nums">
          {HOUSE.limits.inUse(formatUsd(used), formatUsd(cap))}
        </p>
      </div>
    </Card>
  );
}

function Exposure({ board }: { board: Board }) {
  const rows = exposureByAsset(board);
  const any = rows.some((r) => r.calls > 0);
  return (
    <Card title={HOUSE.exposure.title}>
      {any ? (
        <table className="w-full text-left text-body-3 tabular-nums">
          <thead className="text-body-4 whitespace-nowrap text-neutral2">
            <tr>
              <th className="py-1.5 pr-2 font-normal">{HOUSE.exposure.asset}</th>
              <th className="py-1.5 pr-2 text-right font-normal">{HOUSE.exposure.ifUp}</th>
              <th className="py-1.5 text-right font-normal">{HOUSE.exposure.ifDown}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.asset} className="border-t border-surface3">
                <td className="py-2.5 pr-2">
                  <span className="flex items-center gap-2">
                    <AssetLogo asset={r.asset} className="size-5" />
                    <span className="flex flex-col">
                      <span className="text-neutral1">{r.asset}</span>
                      <span className="text-body-4 text-neutral2">{HOUSE.exposure.calls(r.calls)}</span>
                    </span>
                  </span>
                </td>
                <td className={cn("py-2.5 pr-2 text-right", r.up > 0 ? "text-neutral1" : "text-neutral2")}>
                  {formatUsd(r.up)}
                </td>
                <td className={cn("py-2.5 text-right", r.down > 0 ? "text-neutral1" : "text-neutral2")}>
                  {formatUsd(r.down)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="rounded-16 bg-surface2 p-3 text-body-3 text-neutral2">{HOUSE.exposure.none}</p>
      )}
    </Card>
  );
}

/**
 * One check. A failed check is red when it stops the vault (the guardian's pause, a breaker) and amber when it only
 * holds new risk (the House agent's own hold), the same amber as the banner and the status pill.
 */
function Check({ ok, hold = false, children }: { ok: boolean; hold?: boolean; children: ReactNode }) {
  const tone = hold ? "text-warning-ink" : "text-critical";
  return (
    <li className="flex items-start gap-2 text-body-3">
      {ok ? (
        <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
      ) : (
        <CircleAlert aria-hidden className={cn("mt-0.5 size-4 shrink-0", tone)} />
      )}
      <span className={ok ? "text-neutral1" : tone}>{children}</span>
    </li>
  );
}

/** Every breaker in words: the oracle's age and its distance from Chainlink per asset, then the vault's own. */
function SafetyChecks({
  net,
  status,
  nowMs,
  deposits,
}: {
  net: Network;
  status: LiveStatus;
  nowMs: number;
  /** The vault's deposits: the seed links to its own when there was one. */
  deposits: VaultDeposit[] | null;
}) {
  const clock = useClock();
  const v = status.vault;
  const vaultId = currentDeployment(net)?.contracts.HouseVault.id;
  const seedHref =
    deposits?.length === 1 && deposits[0]
      ? hashscanAt(net, deposits[0].consensus)
      : vaultId
        ? hashscanContract(net, vaultId)
        : undefined;
  return (
    <Card title={HOUSE.checks.title} blurb={HOUSE.checks.blurb}>
      <h3 className="text-body-4 text-neutral2">{HOUSE.checks.prices}</h3>
      <ul className="flex flex-col gap-2">
        {ASSETS.map((asset) => {
          const a = status.assets[asset];
          const age = a.supra ? Math.max(0, Math.round((nowMs - a.supra.observedMs) / 1000)) : null;
          const fresh = !a.breakers.oracleStale && age !== null;
          const near = !a.breakers.chainlinkDiverged;
          const bps = a.deviationBps === null ? null : Math.round(a.deviationBps);
          return (
            <Check key={asset} ok={fresh && near && !a.paused}>
              {a.paused
                ? HOUSE.checks.assetPaused(asset)
                : age === null
                  ? HOUSE.checks.oracleUnknown(asset)
                  : fresh
                    ? HOUSE.checks.oracleFresh(asset, age)
                    : HOUSE.checks.oracleStale(asset)}
              <span className="text-neutral2">
                {" · "}
                {bps === null
                  ? HOUSE.checks.chainlinkUnknown
                  : near
                    ? HOUSE.checks.chainlinkNear(bps)
                    : HOUSE.checks.chainlinkFar(bps)}
              </span>
            </Check>
          );
        })}
      </ul>
      {v ? (
        <>
          <h3 className="text-body-4 text-neutral2">{HOUSE.checks.vault}</h3>
          <ul className="flex flex-col gap-2">
            <Check ok={!v.paused}>{v.paused ? HOUSE.checks.guardianPaused : HOUSE.checks.running}</Check>
            <Check ok={!v.breakers.drawdown24h}>
              {v.breakers.drawdown24h
                ? HOUSE.checks.drawdownTripped(v.anchorAtMs ? clock.clock(v.anchorAtMs + DAY_MS) : "tomorrow")
                : HOUSE.checks.drawdownOk}
            </Check>
            <Check ok={!v.breakers.underPrincipalFloor}>
              {v.breakers.underPrincipalFloor ? HOUSE.checks.floorTripped : HOUSE.checks.floorOk}
            </Check>
            <Check ok={!v.breakers.unseeded}>
              {v.breakers.unseeded ? (
                HOUSE.checks.unseeded
              ) : seedHref ? (
                // The seed links to its own deposit; with several deposits, or none read, to the vault's page.
                <HashscanLink href={seedHref} quiet className="inline-flex">
                  {HOUSE.checks.seeded(formatUsd(dollars(v.principal)))}
                </HashscanLink>
              ) : (
                HOUSE.checks.seeded(formatUsd(dollars(v.principal)))
              )}
            </Check>
            <Check ok={!v.houseHold} hold>
              {v.houseHold ? HOUSE.checks.holding : HOUSE.checks.takingRisk}
            </Check>
          </ul>
        </>
      ) : null}
    </Card>
  );
}

/** The House agent's own account: where it lives, where it logs, and the HBAR it pays the network with. */
function AgentCard({
  net,
  agent,
  history,
  dim,
  failed,
  onRetry,
}: {
  net: Network;
  agent: HouseAgent | null;
  /** The House read for the capital chart's range: its HBAR line follows the same range. */
  history: HouseAnswer | null;
  dim: boolean;
  failed: boolean;
  /** Reads the agent again: one Retry covers the whole card, its HBAR and USDC included. */
  onRetry: () => void;
}) {
  const clock = useClock();
  const { lowHbar, criticalHbar, targetHbar } = HOUSE_RULES.float;
  const [hovered, setHovered] = useState<ValuePoint | null>(null);
  const hbar = agent?.hbar ?? null;
  // The value chart draws any amount over time; here the amount is HBAR.
  const line: ValuePoint[] = (history?.hbar ?? []).map((p) => ({ ms: p.ms, usd: p.hbar }));
  const first = line[0];
  const last = line.at(-1);
  const over = history ? overLabel(history.range, first?.ms ?? null, history.readAtMs, clock) : "";
  // Under the refill line the bar is amber, and stays amber under the hold line: holding new risk is the amber state
  // in the banner, the pill and Safety checks; red is kept for a pause or a breaker.
  const tone = hbar === null ? "" : hbar < lowHbar ? "bg-warning" : "bg-success";
  return (
    <Card title={HOUSE.agent.title} blurb={HOUSE.agent.blurb}>
      {agent ? (
        <>
          <dl className="flex flex-col">
            <Row label={HOUSE.agent.account}>
              <HashscanLink href={hashscanAccount(net, agent.account)} className="font-mono">
                {agent.account}
              </HashscanLink>
            </Row>
            {agent.topic ? (
              <Row label={HOUSE.agent.topic}>
                <HashscanLink href={hashscanTopic(net, agent.topic)} className="font-mono">
                  {agent.topic}
                </HashscanLink>
              </Row>
            ) : null}
            <Row label={HOUSE.agent.float}>
              <span className="text-neutral1 tabular-nums">
                {hovered
                  ? `${hovered.usd.toFixed(2)}\u00a0HBAR`
                  : hbar === null
                    ? HOUSE.agent.unread
                    : `${hbar.toFixed(2)}\u00a0HBAR`}
              </span>
            </Row>
            {first && last && line.length > 1 ? (
              <div className="flex flex-col gap-1 pb-2">
                <ValueChart
                  points={line}
                  dim={dim}
                  onHover={setHovered}
                  className="h-20"
                  label={HOUSE.agent.hbarChart(over, first.usd.toFixed(2), last.usd.toFixed(2))}
                />
                <p className="text-body-4 text-neutral2 tabular-nums">
                  {hovered ? clock.dateTime(hovered.ms) : HOUSE.agent.hbarFrom(first.usd.toFixed(2), over)}
                </p>
              </div>
            ) : null}
            {hbar !== null ? (
              <div className="flex flex-col gap-1.5 pb-1">
                <div className="h-1.5 overflow-hidden rounded-full bg-surface3" aria-hidden>
                  <span
                    className={cn("block h-full rounded-full", tone)}
                    style={{ width: `${Math.min(hbar / targetHbar, 1) * 100}%` }}
                  />
                </div>
                <p className="text-body-4 text-neutral2">{HOUSE.agent.floatRule(lowHbar, criticalHbar)}</p>
              </div>
            ) : null}
            <Row label={HOUSE.agent.usdc}>
              <span className="text-neutral1 tabular-nums">
                {agent.usdc === null ? HOUSE.agent.unread : formatUsd(agent.usdc)}
              </span>
            </Row>
          </dl>
          {agent.usdc === null || agent.hbar === null ? (
            <RetryNote text={HOUSE.agent.partFailed} onRetry={onRetry} className="p-3" />
          ) : null}
        </>
      ) : failed ? (
        <RetryNote text={HOUSE.agent.failed} onRetry={onRetry} />
      ) : (
        <span aria-hidden className="h-32 animate-pulse rounded-16 bg-skeleton" />
      )}
    </Card>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-surface3 py-2.5 text-body-3 first:border-t-0">
      <dt className="shrink-0 text-neutral2">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

/** The deployment the market runs on: each contract's job, its id with Copy, and its HashScan page. */
function Contracts({ net }: { net: Network }) {
  const deployment = currentDeployment(net);
  if (!deployment) return null;
  return (
    <Card title={HOUSE.contracts.title} blurb={HOUSE.contracts.version(deployment.version)}>
      <dl className="flex flex-col">
        {CONTRACTS.map((name) => {
          const c = deployment.contracts[name];
          return (
            <Row
              key={name}
              label={
                <span className="flex flex-col">
                  {HOUSE.contracts.names[name]}
                  <span className="text-body-4 text-neutral2">{name}</span>
                </span>
              }
            >
              <span className="inline-flex items-center gap-1">
                <HashscanLink href={hashscanContract(net, c.id)} className="font-mono">
                  {c.id}
                </HashscanLink>
                <CopyButton
                  value={c.id}
                  label={HOUSE.contracts.copy(c.id)}
                  copiedLabel={HOUSE.contracts.copied}
                />
              </span>
            </Row>
          );
        })}
      </dl>
    </Card>
  );
}
