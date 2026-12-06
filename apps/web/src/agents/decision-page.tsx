"use client";

import { type Asset, type Cadence, NEWS_SOURCES } from "@kakehiki/core";
import {
  ArrowRight,
  Check as CheckIcon,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { DECISION, ENFORCER, HOME } from "@/copy/agents";
import { MARKETS } from "@/copy/web";
import { Button, ButtonLink } from "@/kit/button";
import { CheckFigures } from "@/kit/check-figures";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { RetryNote, RowsSkeleton } from "@/kit/states";
import { seriesHref } from "@/markets/model";
import type { Check } from "@/markets/verify-round";
import { hashscanRecord, hashscanTx } from "@/wallet/sign";
import { type AgentView, type DecisionDetail, pictureUrl, useDecision } from "./api";
import { decisionBadge, decisionTitle, pct, sentence } from "./format";
import { verifyDecision } from "./verify-decision";

type Saw = {
  ctx?: {
    assets?: {
      asset: string;
      price: number;
      ms: number;
      move5mBps: number;
      move15mBps: number;
      move60mBps: number;
    }[];
    headlines?: { id: string; source: string; title: string; link: string; publishedMs: number }[];
    series?: { asset: string; cadence: string; up: number; down: number; startS: number }[];
  };
  triggers?: (
    | { kind: "headline"; asset: string; headlineId: string }
    | { kind: "move"; asset: string; bps: number }
    | { kind: "owner" }
    | { kind: "schedule" }
  )[];
  verdict?: { why: string; chance?: number; rejected?: string[]; headlines?: string[]; action: string };
  enforcers?: (keyof typeof ENFORCER)[];
  condition?: string | null;
};

const bps = (v: number) => `${v >= 0 ? "+" : "−"}${(Math.abs(v) / 100).toFixed(2)}%`;

/**
 * One decision (flows/agents.md §2): what it saw, what it weighed, each check with who enforces it, what it did, its
 * thinking cost and grade, and the proof on Hedera with Verify, which rebuilds the hash chain in the browser (A4).
 */
export function DecisionPage({
  id,
  n,
  initial,
}: {
  id: string;
  n: number;
  initial: { agent: AgentView; decision: DecisionDetail } | null;
}) {
  const query = useDecision(id, n, initial);
  if (!query.data) {
    if (query.isError) return <RetryNote text={DECISION.title(n)} onRetry={() => void query.refetch()} />;
    return <RowsSkeleton label={DECISION.title(n)} count={6} />;
  }
  const { agent, decision: d } = query.data;
  const saw = d.inputs as Saw;
  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-body-3 text-neutral2">
        <Link href="/agents" className="hover:text-neutral1">
          {HOME.crumb}
        </Link>
        <ChevronRight aria-hidden className="size-4 text-neutral3" />
        <Link
          href={`/agents/${agent.id}?tab=decisions`}
          className="flex items-center gap-1.5 hover:text-neutral1"
        >
          {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
          <img src={pictureUrl(agent)} alt="" className="size-5 rounded-full bg-surface2" />
          {agent.name}
        </Link>
        <ChevronRight aria-hidden className="size-4 text-neutral3" />
        <span aria-current="page" className="text-neutral1">
          {DECISION.title(d.n)}
        </span>
      </nav>
      <Header agent={agent} d={d} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <SawCard saw={saw} />
          <WeighedCard d={d} saw={saw} />
          <ChecksCard d={d} saw={saw} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <DidCard agent={agent} d={d} />
          <ThinkingCard d={d} />
          {/* Only a call on a round has a next-day grade; a DeFi job's result is its transaction above. */}
          {d.grade || d.roundKey ? <GradeCard d={d} /> : null}
          <ProofCard agent={agent} d={d} />
        </div>
      </div>
    </div>
  );
}

function Header({ agent, d }: { agent: AgentView; d: DecisionDetail }) {
  const clock = useClock();
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-heading-3 text-neutral1">{decisionTitle(d)}</h1>
          <span className={cn("rounded-8 px-2 py-0.5 text-button-3", decisionBadge(d).tone)}>
            {decisionBadge(d).label}
          </span>
          {d.chance !== null ? (
            <span className="text-body-2 text-neutral2 tabular-nums">{Math.round(d.chance * 100)}% sure</span>
          ) : null}
        </div>
        <div className="flex gap-2">
          {d.prevN !== null ? (
            <ButtonLink emphasis="tertiary" size="small" href={`/agents/${agent.id}/decisions/${d.prevN}`}>
              <ChevronLeft aria-hidden />
              {DECISION.prev}
            </ButtonLink>
          ) : null}
          {d.nextN !== null ? (
            <ButtonLink emphasis="tertiary" size="small" href={`/agents/${agent.id}/decisions/${d.nextN}`}>
              {DECISION.next}
              <ChevronRight aria-hidden />
            </ButtonLink>
          ) : null}
        </div>
      </div>
      <p className="max-w-[760px] text-body-1 text-neutral1">{d.why}</p>
      <p className="text-body-3 text-neutral2 tabular-nums">
        #{d.n} · {clock.dateTime(d.atMs)}
      </p>
    </header>
  );
}

function Card({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-subheading-1 text-neutral1">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** The inputs a DeFi job records (worker `agents/jobs.ts`, `treasury-job.ts`); every field is optional across kinds. */
type JobInputs = {
  intent?: { why?: string };
  prices?: { oraclePrice?: number; poolPrice?: number; gapBps?: number };
  stats?: {
    lastClose?: number;
    average?: number;
    averageDays?: number;
    move1hBps?: number;
    move24hBps?: number;
    vol24h?: number;
  };
  position?: {
    health?: number | null;
    debtUsd?: number;
    collateralHbar?: number;
    liquidationPrice?: number | null;
  };
  guard?: { trigger?: number; target?: number; perActionUsd?: number; budgetLeftUsd?: number };
  holdings?: {
    usdcHeld?: number;
    usdcAllowed?: number;
    whbarHeld?: number;
    whbarAllowed?: number;
    hbar?: number;
    usdc?: number;
  };
  plan?: {
    sharePct?: number | null;
    driftPts?: number;
    totalUsd?: number;
    pick?: { kind?: string; usd?: number; hbar?: number; healthAfter?: number } | null;
  };
  proposal?: { offAveragePct?: number; volatility?: string; mul?: number; usd?: number };
};

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const usd = (v: number) => `$${v.toFixed(2)}`;
const hbarPrice = (v: number) => `$${v.toFixed(5)}`;

/** A DeFi job's inputs as labelled figures and its plan in one line; empty for a round call. */
function jobSaw(i: JobInputs): { plan: string | null; facts: { label: string; value: string }[] } {
  const J = DECISION.job;
  const facts: { label: string; value: string }[] = [];
  const add = (label: string, value: string | null) => {
    if (value !== null) facts.push({ label, value });
  };
  const { prices: p, stats: st, position: pos, guard: g, holdings: h, plan, proposal: pr } = i;
  if (pos) {
    add(J.health, isNum(pos.health) ? pos.health.toFixed(2) : null);
    add(J.debt, isNum(pos.debtUsd) ? usd(pos.debtUsd) : null);
    add(J.collateral, isNum(pos.collateralHbar) ? `${pos.collateralHbar} HBAR` : null);
    add(J.liquidation, isNum(pos.liquidationPrice) ? hbarPrice(pos.liquidationPrice) : null);
  }
  if (g) {
    add(J.trigger, isNum(g.trigger) ? g.trigger.toFixed(2) : null);
    add(J.target, isNum(g.target) ? g.target.toFixed(2) : null);
    add(J.perAction, isNum(g.perActionUsd) ? usd(g.perActionUsd) : null);
    add(J.budgetLeft, isNum(g.budgetLeftUsd) ? usd(g.budgetLeftUsd) : null);
  }
  if (h) {
    if (isNum(h.usdcHeld))
      add(J.usdc, `${usd(h.usdcHeld)}${isNum(h.usdcAllowed) ? ` · ${J.allowed(usd(h.usdcAllowed))}` : ""}`);
    if (isNum(h.whbarHeld) && (h.whbarHeld > 0 || (h.whbarAllowed ?? 0) > 0))
      add(
        J.whbar,
        `${h.whbarHeld.toFixed(2)}${isNum(h.whbarAllowed) ? ` · ${J.allowed(h.whbarAllowed.toFixed(2))}` : ""}`,
      );
    add(J.treasuryHbar, isNum(h.hbar) ? `${h.hbar.toFixed(2)} HBAR` : null);
    add(J.treasuryUsdc, isNum(h.usdc) ? usd(h.usdc) : null);
  }
  if (plan) {
    add(J.total, isNum(plan.totalUsd) ? usd(plan.totalUsd) : null);
    add(J.share, isNum(plan.sharePct) ? `${plan.sharePct.toFixed(1)}%` : null);
    add(J.drift, isNum(plan.driftPts) && isNum(plan.sharePct) ? `${plan.driftPts.toFixed(1)} pts` : null);
  }
  if (pr) {
    add(
      J.offAverage,
      isNum(pr.offAveragePct) ? `${pr.offAveragePct > 0 ? "+" : ""}${pr.offAveragePct.toFixed(1)}%` : null,
    );
    add(J.volatility, pr.volatility ?? null);
    add(J.size, isNum(pr.usd) ? `${usd(pr.usd)}${isNum(pr.mul) ? ` (${pr.mul}×)` : ""}` : null);
  }
  if (p) {
    add(J.oracle, isNum(p.oraclePrice) ? hbarPrice(p.oraclePrice) : null);
    add(J.pool, isNum(p.poolPrice) ? hbarPrice(p.poolPrice) : null);
    add(J.gap, isNum(p.gapBps) ? `${(p.gapBps / 100).toFixed(2)}%` : null);
  }
  if (st) {
    add(J.lastClose, isNum(st.lastClose) ? hbarPrice(st.lastClose) : null);
    add(J.average(st.averageDays ?? 7), isNum(st.average) ? hbarPrice(st.average) : null);
    add(J.move1h, isNum(st.move1hBps) ? bps(st.move1hBps) : null);
    add(J.move24h, isNum(st.move24hBps) ? bps(st.move24hBps) : null);
    add(J.vol, isNum(st.vol24h) ? `${(st.vol24h * 100).toFixed(1)}%` : null);
  }
  const pick = plan?.pick;
  const planLine = i.intent?.why
    ? i.intent.why
    : pick && isNum(pick.healthAfter)
      ? pick.kind === "top_up"
        ? J.topUp((pick.hbar ?? 0).toFixed(2), pick.healthAfter.toFixed(2))
        : J.repay(usd(pick.usd ?? 0), pick.healthAfter.toFixed(2))
      : null;
  return { plan: planLine, facts };
}

function SawCard({ saw }: { saw: Saw }) {
  const clock = useClock();
  const assets = saw.ctx?.assets ?? [];
  const headlines = saw.ctx?.headlines ?? [];
  const used = new Set(saw.verdict?.headlines ?? []);
  const job = jobSaw(saw as JobInputs);
  const triggerLine = (saw.triggers ?? [])
    .map((t) =>
      t.kind === "move"
        ? `${t.asset} moved ${bps(t.bps)}`
        : t.kind === "headline"
          ? `a ${t.asset} headline`
          : t.kind === "owner"
            ? "you asked it to check"
            : "its schedule",
    )
    .join(" · ");
  return (
    <Card title={DECISION.saw}>
      {triggerLine ? <p className="text-body-3 text-neutral2">Why now: {triggerLine}</p> : null}
      {assets.length > 0 ? (
        <table className="w-full text-left text-body-3">
          <thead className="text-body-4 text-neutral2">
            <tr>
              <th className="py-1 font-normal">Asset</th>
              <th className="py-1 text-right font-normal">Price</th>
              <th className="py-1 text-right font-normal">5 min</th>
              <th className="hidden py-1 text-right font-normal sm:table-cell">15 min</th>
              <th className="hidden py-1 text-right font-normal sm:table-cell">1 h</th>
              <th className="py-1 text-right font-normal">Oracle second</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {assets.map((a) => (
              <tr key={a.asset} className="border-t border-surface3">
                <td className="py-2 text-neutral1">{a.asset}</td>
                <td className="py-2 text-right text-neutral1">
                  {a.price < 10 ? a.price.toFixed(5) : a.price.toFixed(2)}
                </td>
                <td className="py-2 text-right">{bps(a.move5mBps)}</td>
                <td className="hidden py-2 text-right sm:table-cell">{bps(a.move15mBps)}</td>
                <td className="hidden py-2 text-right sm:table-cell">{bps(a.move60mBps)}</td>
                <td className="py-2 text-right text-neutral2">{clock.clock(a.ms, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {headlines.length > 0 ? (
        <ul className="flex flex-col">
          {headlines.slice(0, 12).map((h) => (
            <li key={h.id} className="flex flex-col gap-0.5 border-t border-surface3 py-2 first:border-t-0">
              <a
                href={h.link}
                target="_blank"
                rel="noreferrer noopener"
                className={cn(
                  "text-body-3 hover:underline",
                  used.has(h.id) ? "text-neutral1" : "text-neutral2",
                )}
              >
                {h.title}
                <ExternalLink aria-hidden className="ml-1 inline size-3" />
              </a>
              <span className="text-body-4 text-neutral2">
                {sourceName(h.source)} · {clock.ago(h.publishedMs)}
                {used.has(h.id) ? <span className="text-accent1-ink"> · it relied on this</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {job.plan ? (
        <p className="text-body-2 text-neutral1">
          <span className="text-neutral2">{DECISION.job.plan}: </span>
          {job.plan}
        </p>
      ) : null}
      {job.facts.length > 0 ? (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-body-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
          {job.facts.map((f) => (
            <div key={f.label} className="contents">
              <dt className="text-neutral2">{f.label}</dt>
              <dd className="text-neutral1 tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {assets.length === 0 && headlines.length === 0 && job.facts.length === 0 && !job.plan ? (
        <p className="text-body-3 text-neutral2">{DECISION.none}</p>
      ) : null}
    </Card>
  );
}

function WeighedCard({ d, saw }: { d: DecisionDetail; saw: Saw }) {
  const rejected = saw.verdict?.rejected ?? [];
  const chance = saw.verdict?.chance;
  const sure = typeof chance === "number" && Number.isFinite(chance) ? chance : null;
  // The headline already says its reason: here only what it adds (its chance, what it turned down).
  const repeats = saw.verdict?.why === d.why;
  // Its chance is already in the header beside the outcome.
  if (saw.verdict && repeats && rejected.length === 0 && (sure === null || d.chance !== null)) return null;
  return (
    <Card title={DECISION.weighed}>
      {saw.verdict ? (
        <p className="text-body-2 text-neutral1">
          {repeats ? null : saw.verdict.why}
          {sure !== null ? (
            <span className={repeats ? undefined : "text-neutral2"}>
              {repeats ? "" : " · "}
              {DECISION.chance(pct(sure, 0))}
            </span>
          ) : null}
        </p>
      ) : (
        <p className="text-body-3 text-neutral2">{d.model ? DECISION.none : DECISION.noModel}</p>
      )}
      {rejected.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {rejected.map((r) => (
            <li key={r} className="flex items-start gap-2 text-body-3 text-neutral2">
              <X aria-hidden className="mt-0.5 size-4 shrink-0 text-neutral3" />
              {r}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

function ChecksCard({ d, saw }: { d: DecisionDetail; saw: Saw }) {
  const checks = d.checks;
  return (
    <Card title={DECISION.checks}>
      {checks.length === 0 ? (
        <p className="text-body-3 text-neutral2">{DECISION.none}</p>
      ) : (
        <ul className="flex flex-col">
          {checks.map((c, i) => {
            const who = saw.enforcers?.[i];
            return (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: a record's checks are fixed and never reorder
                key={`${c.name}-${i}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-surface3 py-2.5 first:border-t-0"
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full [&_svg]:size-3",
                    c.pass ? "bg-success text-on-fill" : "bg-critical text-on-fill",
                  )}
                >
                  {c.pass ? (
                    <CheckIcon strokeWidth={3} aria-label="passed" />
                  ) : (
                    <X strokeWidth={3} aria-label="failed" />
                  )}
                </span>
                <span className="text-body-2 text-neutral1">{sentence(c.name)}</span>
                <span className="text-body-3">
                  <CheckFigures value={c.value} limit={c.limit} pass={c.pass} />
                </span>
                {who ? (
                  <span className="ml-auto rounded-8 bg-surface2 px-1.5 py-0.5 text-button-4 text-neutral2">
                    {ENFORCER[who] ?? who}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {saw.condition ? (
        <p className="text-body-3 text-neutral2">
          {DECISION.condition[saw.condition] ?? DECISION.conditionOther}
        </p>
      ) : null}
    </Card>
  );
}

/** The round a call was on (`ASSET:cadence:startS`), opening its series, where Past rounds hold its result and proof. */
function RoundLink({ roundKey }: { roundKey: string }) {
  const clock = useClock();
  const [asset, cadence, start] = roundKey.split(":") as [Asset, Cadence, string];
  const startMs = Number(start) * 1000;
  if (!(cadence in MARKETS.cadence) || !Number.isFinite(startMs)) return null;
  const endMs = startMs + (cadence === "15m" ? 900_000 : 300_000);
  return (
    <Link
      href={seriesHref(asset, cadence)}
      className="inline-flex items-center gap-1 self-start text-body-3 text-accent1 hover:underline focus-visible:underline"
    >
      {DECISION.round(`${asset} ${MARKETS.cadence[cadence]}`, clock.window(startMs, endMs))}
      <ArrowRight aria-hidden className="size-3.5" />
    </Link>
  );
}

/** A headline's source in words: a built-in source by its name, an owner's feed by its host. */
function sourceName(source: string): string {
  if (source.startsWith("feed:")) {
    try {
      return new URL(source.slice(5)).host;
    } catch {
      return source.slice(5);
    }
  }
  return NEWS_SOURCES.find((s) => s.id === source)?.name ?? source;
}

function DidCard({ agent, d }: { agent: AgentView; d: DecisionDetail }) {
  return (
    <Card title={DECISION.did}>
      <p className="text-body-2 text-neutral1">
        {d.outcome === "act" ? decisionTitle(d) : HOME.decisions[d.outcome]}
        {d.px ? <span className="text-neutral2"> {DECISION.at(d.action, d.px)}</span> : null}
      </p>
      {d.executionState ? (
        <p className="text-body-3 text-neutral2">{HOME.execution[d.executionState] ?? d.executionState}</p>
      ) : null}
      {d.executionTxId ? (
        <HashscanLink href={hashscanTx(agent.net, d.executionTxId)} className="font-mono text-body-4">
          {d.executionTxId}
        </HashscanLink>
      ) : null}
      {d.sentTxs
        .filter((t) => t !== d.executionTxId)
        .map((t) => (
          <HashscanLink key={t} href={hashscanTx(agent.net, t)} className="font-mono text-body-4">
            {t}
          </HashscanLink>
        ))}
      {d.roundKey ? <RoundLink roundKey={d.roundKey} /> : null}
    </Card>
  );
}

function ThinkingCard({ d }: { d: DecisionDetail }) {
  const total = d.calls.reduce((s, c) => s + c.costUsd, 0);
  return (
    <Card
      title={DECISION.thinking}
      aside={<span className="text-body-2 tabular-nums">${total.toFixed(4)}</span>}
    >
      {d.calls.length === 0 ? (
        <p className="text-body-3 text-neutral2">{DECISION.noModel}</p>
      ) : (
        <ul className="flex flex-col">
          {d.calls.map((c, i) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: a decision's model calls are fixed and never reorder
              key={`${c.purpose}-${i}`}
              className="flex flex-wrap justify-between gap-x-3 border-t border-surface3 py-2 text-body-3 first:border-t-0"
            >
              <span className="text-neutral1">
                {c.purpose} · {c.model}
                {c.effort ? ` (${c.effort})` : ""}
              </span>
              <span className="text-neutral2 tabular-nums">
                {c.tokens.toLocaleString()} tokens · {(c.ms / 1000).toFixed(1)} s · ${c.costUsd.toFixed(4)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function GradeCard({ d }: { d: DecisionDetail }) {
  const g = d.grade as { result?: string; brier?: number; lesson?: string; pnlUsd?: number } | null;
  return (
    <Card title={DECISION.grade}>
      {g ? (
        <div className="flex flex-col gap-1 text-body-3">
          {g.result ? <p className="text-body-2 text-neutral1">{g.result}</p> : null}
          {typeof g.brier === "number" ? <p className="text-neutral2">Brier {g.brier.toFixed(3)}</p> : null}
          {g.lesson ? <p className="text-neutral2">{g.lesson}</p> : null}
        </div>
      ) : (
        <p className="text-body-3 text-neutral2">{DECISION.gradePending}</p>
      )}
    </Card>
  );
}

function ProofCard({ agent, d }: { agent: AgentView; d: DecisionDetail }) {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [state, setState] = useState<"idle" | "running" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setState("running");
    setError(null);
    try {
      setChecks(await verifyDecision(agent, d));
      setState("idle");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState("failed");
    }
  };
  const allOk = checks?.every((c) => c.ok) ?? false;
  return (
    <Card title={DECISION.proof}>
      <dl className="flex flex-col gap-1.5 text-body-3">
        <div className="flex justify-between gap-2">
          <dt className="text-neutral2">Decision record</dt>
          <dd>
            {agent.decisionTopicId && d.decisionSeq ? (
              <HashscanLink
                href={hashscanRecord(agent.net, agent.decisionTopicId, d.decisionSeq)}
                className="tabular-nums"
              >
                {agent.decisionTopicId} · #{d.decisionSeq}
              </HashscanLink>
            ) : (
              HOME.decisions.pending
            )}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-neutral2">Execution record</dt>
          <dd className="tabular-nums">
            {agent.decisionTopicId && d.executionSeq ? (
              <HashscanLink href={hashscanRecord(agent.net, agent.decisionTopicId, d.executionSeq)}>
                #{d.executionSeq}
              </HashscanLink>
            ) : (
              DECISION.none
            )}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-neutral2">Record hash</dt>
          <dd className="font-mono text-body-4">{d.recordHash.slice(0, 18)}…</dd>
        </div>
      </dl>
      <Button
        emphasis="secondary"
        size="medium"
        disabled={!d.decisionSeq}
        loading={state === "running"}
        onClick={() => void run()}
      >
        <ShieldCheck aria-hidden />
        {state === "running" ? DECISION.verifying : DECISION.verify}
      </Button>
      {checks ? (
        <div className="flex flex-col gap-2" role="status">
          <p className={cn("text-body-2", allOk ? "text-success" : "text-critical")}>
            {allOk ? DECISION.matches : DECISION.differs}
          </p>
          <ul className="flex flex-col gap-1.5">
            {checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2 text-body-3">
                {c.ok ? (
                  <CheckIcon aria-label="passed" className="mt-0.5 size-4 shrink-0 text-success" />
                ) : (
                  <X aria-label="failed" className="mt-0.5 size-4 shrink-0 text-critical" />
                )}
                <span className="flex flex-col">
                  <span className="text-neutral1">{c.label}</span>
                  {c.detail ? <span className="text-body-4 text-neutral2">{c.detail}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-body-3 text-critical">
          {DECISION.differs} · {error}
        </p>
      ) : null}
    </Card>
  );
}
