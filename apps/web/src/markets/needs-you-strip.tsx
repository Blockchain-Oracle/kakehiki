"use client";

import { condition, type Network } from "@kakehiki/core";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { useClock } from "@/clock/use-clock";
import { CALLS, NEEDS } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { TokenLogo } from "@/kit/token-logo";
import { useNow } from "@/live/clock";
import { useMoney } from "@/settings/use-money";
import { type ActiveAccount, useAccountSnapshot } from "@/wallet/active-account";
import type { AccountSnapshot } from "@/wallet/mirror";
import { CollectTo } from "./collect-to";
import { formatUsdc } from "./format";
import { needsYouOf } from "./needs-you";
import { sweepAtMs } from "./position-model";
import { useCollect } from "./use-collect";
import { type MyPosition, ownersOf, useMyCalls } from "./use-my-calls";

type Group = "wins" | "voided" | "waiting" | "stuck";

/** The strip where the page doesn't already read the account's calls: the Markets home and the account panel. */
export function AccountNeedsYou({
  net,
  account,
  className,
}: {
  net: Network;
  account: ActiveAccount;
  className?: string;
}) {
  const snapshot = useAccountSnapshot(account);
  const calls = useMyCalls(net, ownersOf(account, snapshot.data));
  const nowMs = useNow(0);
  const positions = calls.data?.positions ?? [];
  if (positions.length === 0) return null;
  return (
    <div className={className}>
      <NeedsYouStrip
        net={net}
        account={account}
        snapshot={snapshot.data}
        positions={positions}
        nowMs={nowMs}
        compact
      />
    </div>
  );
}

/**
 * "Needs you" (D40, D41): winnings to collect, voided stakes to get back, a payment the house kept, rounds nobody
 * finished, one row each with the one action that settles it, so nothing waits on a page nobody opens. Full in
 * Portfolio; compact (no second line, a link to Portfolio) on the Markets home and in the account panel. Shows nothing
 * when nothing needs the person.
 */
export function NeedsYouStrip({
  net,
  account,
  snapshot,
  positions,
  nowMs,
  compact = false,
}: {
  net: Network;
  account: ActiveAccount | null;
  snapshot: AccountSnapshot | null | undefined;
  positions: readonly MyPosition[];
  nowMs: number;
  compact?: boolean;
}) {
  const clock = useClock();
  const id = useId();
  const money = useMoney();
  const collect = useCollect({ net, account, snapshot });
  const [busy, setBusy] = useState<Group | null>(null);
  const [collectTo, setCollectTo] = useState<bigint | null>(null);
  const needs = needsYouOf(positions, nowMs);
  if (needs.count === 0) return null;

  const run = async (group: Group, go: () => Promise<boolean>) => {
    setBusy(group);
    try {
      await go();
    } finally {
      setBusy(null);
    }
  };
  const amount = (value: bigint) => money(formatUsdc(value));
  const rows: { key: Group; title: string; body: string | null; action: ReactNode }[] = [];

  if (needs.wins.positions.length > 0) {
    const n = needs.wins.positions.length;
    rows.push({
      key: "wins",
      title: NEEDS.wins(n, amount(needs.wins.owed)),
      body: NEEDS.winsBody,
      action: (
        <Button
          size="small"
          variant="branded"
          loading={busy === "wins"}
          disabled={collect.busy}
          onClick={() =>
            void run("wins", () =>
              collect.collect(needs.wins.positions, "collect", needs.wins.owed, NEEDS.label(n)),
            )
          }
        >
          {CALLS.collectAll(n, amount(needs.wins.owed))}
        </Button>
      ),
    });
  }
  if (needs.voided.positions.length > 0) {
    const n = needs.voided.positions.length;
    const sweep = Math.min(...needs.voided.positions.map((p) => sweepAtMs(p.endMs)));
    rows.push({
      key: "voided",
      title: NEEDS.voided(n, amount(needs.voided.owed)),
      body: NEEDS.voidedBody(clock.clock(sweep)),
      action: (
        <Button
          size="small"
          variant="branded"
          loading={busy === "voided"}
          disabled={collect.busy}
          onClick={() =>
            void run("voided", () =>
              collect.collect(needs.voided.positions, "stake-back", needs.voided.owed, NEEDS.label(n)),
            )
          }
        >
          {CALLS.stakeBack}
        </Button>
      ),
    });
  }
  if (needs.waiting.count > 0) {
    const owed = needs.waiting.owed;
    const canHere = snapshot?.usdc != null && !needs.waiting.frozen;
    rows.push({
      key: "waiting",
      title: NEEDS.waiting(amount(owed)),
      body: canHere
        ? CALLS.acceptsNow
        : condition(needs.waiting.frozen ? "payout-frozen" : "payout-unassociated", net).copy,
      action: (
        <>
          {canHere ? (
            <Button
              size="small"
              variant="branded"
              loading={busy === "waiting"}
              disabled={collect.busy}
              onClick={() =>
                void run("waiting", async () =>
                  collect.self ? collect.claim(collect.self, owed, account?.accountId ?? "") : false,
                )
              }
            >
              {CALLS.collect(amount(owed))}
            </Button>
          ) : null}
          <Button
            size="small"
            emphasis="secondary"
            disabled={collect.busy}
            onClick={() => setCollectTo(owed)}
          >
            {CALLS.collectTo}
          </Button>
        </>
      ),
    });
  }
  if (needs.stuck.length > 0) {
    const n = needs.stuck.length;
    const upTo = needs.stuck.reduce((sum, p) => sum + BigInt(p.payout), BigInt(0));
    rows.push({
      key: "stuck",
      title: NEEDS.stuck(n),
      body: NEEDS.stuckBody,
      action: (
        <Button
          size="small"
          variant="branded"
          loading={busy === "stuck"}
          disabled={collect.busy}
          onClick={() =>
            void run("stuck", () => collect.collect(needs.stuck, "collect", upTo, NEEDS.label(n)))
          }
        >
          {CALLS.finish}
        </Button>
      ),
    });
  }

  return (
    <section
      aria-labelledby={id}
      className={cn("rounded-20 border border-accent1/30 bg-accent2/40", compact ? "px-3 py-2" : "px-4 py-3")}
    >
      <div className="flex items-center justify-between gap-3 pb-1">
        <h2 id={id} className="flex items-center gap-2 text-subheading-2 text-neutral1">
          <span aria-hidden className="size-2 rounded-full bg-accent1" />
          {NEEDS.title}
        </h2>
        {compact ? (
          <Link
            href="/portfolio/calls"
            className="inline-flex min-h-9 items-center gap-0.5 text-body-3 text-accent1-ink hover:underline"
          >
            {NEEDS.see}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      <ul className="divide-y divide-surface3">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
            <TokenLogo symbol="USDC" className={compact ? "size-6" : "size-8"} />
            <div className="min-w-0 flex-[1_1_12rem]">
              <p className="text-body-2 text-neutral1 tabular-nums">{row.title}</p>
              {/* Compact keeps only the reason a payment waits: without it "Collect to another address" says nothing. */}
              {(!compact || row.key === "waiting") && row.body ? (
                <p className="text-body-3 text-neutral2">{row.body}</p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 max-md:basis-full max-md:pl-9 md:ml-auto md:justify-end">
              {row.action}
            </div>
          </li>
        ))}
      </ul>
      <CollectTo
        owed={collectTo}
        busy={collect.busy}
        onClose={() => setCollectTo(null)}
        onCollect={(to, label) => collect.claim(to, collectTo ?? BigInt(0), label)}
      />
    </section>
  );
}
