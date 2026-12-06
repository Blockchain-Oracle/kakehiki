"use client";

import { Check, Clock } from "lucide-react";
import Link from "next/link";
import { useDecision } from "@/agents/api";
import { useClock } from "@/clock/use-clock";
import { TREASURY_COPY as T } from "@/copy/treasury";
import { formatHbar, formatUsdc } from "@/format";
import { AccountAvatar } from "@/kit/account-avatar";
import { ButtonLink } from "@/kit/button";
import { cn } from "@/kit/cn";
import { HashscanLink } from "@/kit/hashscan-link";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { useDeviceSettings } from "@/settings/store";
import { hashscanAt, hashscanTx } from "@/wallet/sign";
import { type ProposalView, type TreasuryView, useTreasury } from "./api";
import { FMT, moveLine, STATE_TONE, stillNeeded, who } from "./model";
import { Actions, Outcome, Proposer, useProposalActions } from "./proposal-row";

const P = T.proposal;

/** `/treasury/<0.0.x>/<scheduleId>`: one proposal, decoded from the chain, with every owner's signature and its links. */
export function ProposalPage({ account, scheduleId }: { account: string; scheduleId: string }) {
  const { network } = useDeviceSettings();
  const query = useTreasury(network, account);
  const view = query.data;
  if (query.isError && view === undefined)
    return <RetryNote text={T.page.readFailed} onRetry={() => void query.refetch()} />;
  if (view === undefined) return <RowsSkeleton label={T.proposal.schedule} count={5} />;
  const p = view?.proposals.find((x) => x.scheduleId === scheduleId);
  if (!view || !p) {
    return (
      <div className="flex flex-col items-start gap-4">
        <EmptyNote title={P.notFound} />
        <ButtonLink href={view ? `/treasury/${account}` : "/treasury"} emphasis="secondary">
          {P.back}
        </ButtonLink>
      </div>
    );
  }
  return <Proposal view={view} p={p} />;
}

function Proposal({ view, p }: { view: TreasuryView; p: ProposalView }) {
  const clock = useClock();
  const a = useProposalActions(view, p);
  const unknown = p.move.kind === "unknown";
  const facts = details(p);
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link href={`/treasury/${view.accountId}`} className="text-body-3 text-neutral2 hover:text-neutral1">
          {view.name}
        </Link>
        <span className={cn("w-fit rounded-8 px-1.5 text-button-4", STATE_TONE[p.state])}>
          {T.states[p.state]}
        </span>
        <h1 className={cn("text-heading-3", unknown ? "text-critical" : "text-neutral1")}>
          {moveLine(p.move, (id) => who(id, a.you))}
        </h1>
        {p.move.kind === "unknown" ? (
          <p className="text-body-2 text-critical">{P.unknownWhy(p.move.why)}</p>
        ) : null}
        <Proposer view={view} p={p} you={a.you} />
      </header>

      {facts.length ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-20 border border-surface3 p-5 text-body-3">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-neutral2">{k}</dt>
              <dd className="text-neutral1 tabular-nums">{v}</dd>
            </div>
          ))}
          {p.quote && p.move.kind === "swap" ? (
            <dd className="col-span-2 text-body-4 text-neutral2">
              {P.minNote(FMT.price(p.quote.usdPerHbar), clock.dateTime(p.quote.atMs))}
            </dd>
          ) : null}
        </dl>
      ) : null}

      {p.agentId && p.decisionSeq !== null ? <Reasons agentId={p.agentId} seq={p.decisionSeq} /> : null}

      <section
        aria-label={P.signatures(p.signers.length, view.owners.length, view.threshold, p.state)}
        className="flex flex-col gap-3"
      >
        <h2 className="text-subheading-1 text-neutral1">
          {P.signatures(p.signers.length, view.owners.length, view.threshold, p.state)}
        </h2>
        <ul className="overflow-hidden rounded-20 border border-surface3">
          {[...view.owners, ...(p.move.kind === "owners" ? (p.move.accounts ?? []) : [])]
            .filter((o, i, all) => all.findIndex((x) => x.accountId === o.accountId) === i)
            .map((o) => {
              const s = p.signers.find((x) => x.accountId === o.accountId);
              return (
                <li
                  key={o.accountId}
                  className="flex items-start gap-3 border-surface3 border-b px-4 py-3 last:border-b-0 sm:items-center"
                >
                  <AccountAvatar seed={o.accountId} size={32} />
                  {/* On a phone the signature drops under the account rather than sharing its line. */}
                  <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <span className="flex min-w-0 flex-col">
                      <span className="text-body-2 text-neutral1 tabular-nums">
                        {who(o.accountId, a.you)}
                      </span>
                      {who(o.accountId, a.you) !== o.accountId ? (
                        <span className="text-body-4 text-neutral2 tabular-nums">{o.accountId}</span>
                      ) : null}
                    </span>
                    {s ? (
                      <span className="flex flex-col text-body-3 text-success sm:items-end">
                        <span className="flex items-center gap-1.5">
                          <Check className="size-4 shrink-0" /> {P.signedAt(clock.dateTime(s.atS * 1000))}
                        </span>
                        {s.via === "evm" ? (
                          <span className="text-body-4 text-neutral2">{P.viaEvm}</span>
                        ) : null}
                      </span>
                    ) : (
                      <span className="text-body-3 text-neutral2">
                        {p.state === "waiting"
                          ? P.notYet
                          : p.state === "executed"
                            ? P.notNeeded
                            : P.didntSign}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
        </ul>
      </section>

      <section className="flex flex-col gap-3 rounded-20 border border-surface3 p-5">
        {p.state === "waiting" ? (
          <>
            <span className="flex items-center gap-1.5 text-body-3 text-neutral2">
              <Clock className="size-4" /> {P.expires(clock.dateTime(p.expiresAtMs))}
            </span>
            <Actions view={view} p={p} a={a} more={stillNeeded(view, p)} unknown={unknown} />
          </>
        ) : (
          <Outcome view={view} p={p} link={false} />
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-surface3 border-t pt-3">
          <HashscanLink href={hashscanTx(view.net, p.createTx)}>
            {P.schedule} {p.scheduleId}
          </HashscanLink>
          {p.executedTs ? (
            <HashscanLink href={hashscanAt(view.net, p.executedTs)}>{P.executedTx(p.move.kind)}</HashscanLink>
          ) : null}
        </div>
        <span className="text-body-4 text-neutral2">
          {P.created} {clock.dateTime(p.createdAtMs)}
        </span>
      </section>
    </div>
  );
}

function details(p: ProposalView): [string, string][] {
  const m = p.move;
  switch (m.kind) {
    case "hbar":
      return [
        [T.propose.to, m.to],
        [T.propose.amount, `${formatHbar(BigInt(m.tinybars))} HBAR`],
      ];
    case "usdc":
      return [
        [T.propose.to, m.to],
        [T.propose.amount, `${formatUsdc(BigInt(m.units))} USDC`],
      ];
    case "swap":
      return m.from === "HBAR"
        ? [
            [T.propose.amount, `${formatHbar(BigInt(m.amountIn))} HBAR`],
            [T.propose.minOut, `${formatUsdc(BigInt(m.minOut))} USDC`],
          ]
        : [
            [T.propose.amount, `${formatUsdc(BigInt(m.amountIn))} USDC`],
            [T.propose.minOut, `${formatHbar(BigInt(m.minOut))} HBAR`],
          ];
    case "allowance":
      return [
        ["Spender", m.spender],
        [T.propose.amount, `${formatUsdc(BigInt(m.units))} USDC`],
      ];
    case "owners":
      return [
        [
          T.propose.newOwners,
          (m.accounts ?? []).map((o) => o.accountId).join(", ") || `${m.keys.length} keys`,
        ],
        [T.propose.newThreshold, T.new.thresholdChip(m.threshold, m.keys.length)],
      ];
    case "unknown":
      return [];
  }
}

/** The agent's reasons, from its decision record on its own topic. */
function Reasons({ agentId, seq }: { agentId: string; seq: number }) {
  const decision = useDecision(agentId, seq);
  const d = decision.data;
  if (!d) return null;
  return (
    <section className="flex flex-col gap-2 rounded-20 bg-surface2 p-5">
      <h2 className="text-subheading-2 text-neutral1">{P.reasons}</h2>
      <p className="text-body-2 text-neutral1">{d.decision.why}</p>
      <Link
        href={`/agents/${agentId}/decisions/${seq}`}
        className="text-body-3 text-accent1-ink hover:underline"
      >
        #{seq}
      </Link>
    </section>
  );
}
