"use client";

import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { CALLS, MARKETS, SELL } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { useMoney } from "@/settings/use-money";
import { callLine, strikeOf } from "./call-line";
import { CollectTo } from "./collect-to";
import { formatUsdc } from "./format";
import { PAY_CODE, type PositionState, positionState, sellTerms } from "./position-model";
import type { ProofRound } from "./proof-sheet";
import { SellBack } from "./sell-back";
import { ShareCall } from "./share-call";
import { Stamp } from "./stamp";
import { useCollect } from "./use-collect";
import { type MyPosition, ownersOf, useMyCalls } from "./use-my-calls";
import type { TicketState } from "./use-ticket";

/** Chips beyond this many go to Portfolio. */
const SHOWN = 6;

/**
 * "Your calls" on a series page (web.md: under the chart, before the tabs): this series' calls in the next, live and
 * last rounds, and any older one that still needs you, each with where it stands and the one thing it lets you do:
 * sell a live call back, collect a win, get a voided stake back, take a waiting payment. Results carry their stamp,
 * the closing price and its second, Proof and Share. Nothing shows until you've called this series.
 */
export function YourCalls({
  ticket,
  onProof,
}: {
  ticket: TicketState;
  onProof: (round: ProofRound) => void;
}) {
  const clock = useClock();
  const { net, series, account, snapshot, nowMs } = ticket;
  const owners = ownersOf(account, snapshot);
  const calls = useMyCalls(net, owners);
  const collect = useCollect({ net, account, snapshot });
  const money = useMoney();
  const [selling, setSelling] = useState<MyPosition | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [collectTo, setCollectTo] = useState<bigint | null>(null);
  const [sharing, setSharing] = useState<MyPosition | null>(null);

  const all = calls.data?.positions ?? [];
  const claimOwed = all.reduce((sum, p) => {
    const s = positionState(p, nowMs);
    return s.kind === "claimable" ? sum + s.amount : sum;
  }, BigInt(0));
  const mine = all
    .filter((p) => p.asset === series.asset && p.cadence === series.cadence)
    .map((p) => ({ p, state: positionState(p, nowMs) }))
    .filter(({ p, state }) => p.startMs >= series.previous.startMs || stillShown(state))
    .sort((a, b) => b.p.startMs - a.p.startMs || b.p.id - a.p.id);
  if (mine.length === 0) return null;

  const run = async (p: MyPosition, go: () => Promise<boolean>) => {
    setBusyId(p.id);
    try {
      await go();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="your-calls" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="your-calls" className="text-subheading-1 text-neutral1">
          {CALLS.title}
        </h2>
        {mine.length > SHOWN ? (
          <Link
            href="/portfolio/calls"
            className="inline-flex items-center gap-0.5 text-body-3 text-accent1-ink hover:underline"
          >
            {CALLS.seeAll}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      <ul className="flex flex-col gap-2">
        {mine.slice(0, SHOWN).map(({ p, state }) => (
          <CallRow
            key={p.id}
            p={p}
            state={state}
            ticket={ticket}
            money={money}
            busy={busyId === p.id}
            locked={collect.busy}
            canClaimHere={snapshot?.usdc != null}
            claimOwed={claimOwed}
            onSell={() => setSelling(p)}
            onCollect={(kind, owed) =>
              void run(p, () =>
                collect.collect([p], kind, owed, `${p.asset} ${clock.window(p.startMs, p.endMs)}`),
              )
            }
            onClaim={() =>
              void run(p, async () =>
                collect.self ? collect.claim(collect.self, claimOwed, account?.accountId ?? "") : false,
              )
            }
            onClaimTo={() => setCollectTo(claimOwed)}
            onProof={() =>
              onProof({
                startMs: p.startMs,
                endMs: p.endMs,
                open: strikeOf(p.round.open),
                close: strikeOf(p.round.close),
              })
            }
            onShare={() => setSharing(p)}
          />
        ))}
      </ul>
      <SellBack ticket={ticket} position={selling} onClose={() => setSelling(null)} />
      <CollectTo
        owed={collectTo}
        busy={collect.busy}
        onClose={() => setCollectTo(null)}
        onCollect={(to, label) => collect.claim(to, collectTo ?? BigInt(0), label)}
      />
      <ShareCall net={net} position={sharing} onClose={() => setSharing(null)} />
    </section>
  );
}

/** Older calls stay on the series page only while something is still happening or yours to do. */
function stillShown(state: PositionState): boolean {
  return (
    (state.kind === "won" && !state.paid) ||
    state.kind === "voided" ||
    state.kind === "claimable" ||
    state.kind === "stuck" ||
    state.kind === "waiting" ||
    state.kind === "selling"
  );
}

function CallRow({
  p,
  state,
  ticket,
  money,
  busy,
  locked,
  canClaimHere,
  claimOwed,
  onSell,
  onCollect,
  onClaim,
  onClaimTo,
  onProof,
  onShare,
}: {
  p: MyPosition;
  state: PositionState;
  ticket: TicketState;
  money: (text: string) => string;
  busy: boolean;
  locked: boolean;
  canClaimHere: boolean;
  claimOwed: bigint;
  onSell: () => void;
  onCollect: (kind: "collect" | "stake-back", owed: bigint) => void;
  onClaim: () => void;
  onClaimTo: () => void;
  onProof: () => void;
  onShare: () => void;
}) {
  const clock = useClock();
  const { net, series, nowMs } = ticket;
  const up = p.side === "up";
  const side = up ? MARKETS.up : MARKETS.down;
  const payout = BigInt(p.payout);
  // What the house would pay for it now: only while this series' live lane quotes its round.
  const q =
    state.kind === "live" && series.lane.lane === "live" && series.live.startMs === p.startMs
      ? series.quote
      : null;
  const worth = q ? (sellTerms(payout, up ? q.fairUp : 1 - q.fairUp, q.spread)?.proceeds ?? null) : null;
  const said = callLine(p, state, { net, nowMs, clock, money, worth, acceptsUsdc: canClaimHere });

  let action: React.ReactNode = null;
  switch (state.kind) {
    case "live":
      if (said.sellable && worth !== null) {
        action = (
          <Button size="small" emphasis="secondary" onClick={onSell}>
            {SELL.open(money(formatUsdc(worth)))}
          </Button>
        );
      }
      break;
    case "stuck":
      action = (
        <Button
          size="small"
          variant="branded"
          loading={busy}
          disabled={locked}
          onClick={() => onCollect("collect", payout)}
        >
          {CALLS.finish}
        </Button>
      );
      break;
    case "won":
      if (!state.paid && !state.paying) {
        action = (
          <Button
            size="small"
            variant="branded"
            loading={busy}
            disabled={locked}
            onClick={() => onCollect("collect", state.amount)}
          >
            {CALLS.collect(money(formatUsdc(state.amount)))}
          </Button>
        );
      }
      break;
    case "claimable":
      action = (
        <span className="flex flex-wrap items-center gap-2 md:justify-end">
          {canClaimHere && state.code !== PAY_CODE.frozen ? (
            <Button size="small" variant="branded" loading={busy} disabled={locked} onClick={onClaim}>
              {CALLS.collect(money(formatUsdc(claimOwed)))}
            </Button>
          ) : null}
          <Button size="small" emphasis="secondary" disabled={locked} onClick={onClaimTo}>
            {CALLS.collectTo}
          </Button>
        </span>
      );
      break;
    case "voided":
      action = (
        <Button
          size="small"
          variant="branded"
          loading={busy}
          disabled={locked}
          onClick={() => onCollect("stake-back", state.amount)}
        >
          {CALLS.stakeBack}
        </Button>
      );
      break;
  }

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-20 border border-surface3 bg-surface1 px-4 py-3">
      <span
        aria-hidden
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4",
          up ? "bg-up-secondary text-up" : "bg-down-secondary text-down",
        )}
      >
        {up ? <ArrowUp strokeWidth={2.5} /> : <ArrowDown strokeWidth={2.5} />}
      </span>
      <div className="min-w-0 flex-[1_1_12rem]">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body-2 text-neutral1 tabular-nums">
          <span>
            {side} · {money(formatUsdc(BigInt(p.stake)))}
          </span>
          <span className="text-body-3 text-neutral2">{clock.window(p.startMs, p.endMs)}</span>
          {said.stamp ? <Stamp tone={said.stamp.tone}>{said.stamp.text}</Stamp> : null}
          {p.agent ? <span className="text-body-3 text-neutral2">{CALLS.byAgent(p.agent)}</span> : null}
        </p>
        <p className="text-body-3 text-neutral2 tabular-nums">
          {said.line}
          {said.finished && said.result ? <span className="block">{said.result}</span> : null}
        </p>
      </div>
      {/* Phones: the actions take their own row, so the text keeps the row's width. */}
      <div className="flex flex-wrap items-center gap-2 max-md:basis-full max-md:pl-11 md:ml-auto md:shrink-0 md:justify-end">
        {action}
        {said.finished && p.round.status !== "open" ? (
          <>
            <Button size="small" emphasis="tertiary" onClick={onProof}>
              {CALLS.proof}
            </Button>
            {state.kind === "won" || state.kind === "lost" ? (
              <Button size="small" emphasis="tertiary" onClick={onShare}>
                {CALLS.share}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
    </li>
  );
}
