"use client";

import type { Network } from "@kakehiki/core";
import { X } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { useClock } from "@/clock/use-clock";
import { AWAY } from "@/copy/web";
import { formatUsd } from "@/format";
import { ButtonLink } from "@/kit/button";
import { IconButton } from "@/kit/icon-button";
import { useDeviceSettings } from "@/settings/store";
import { useMoney } from "@/settings/use-money";
import { type ActiveAccount, useConnections } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";

const BEAT_MS = 60_000;

interface AwaySummary {
  sinceMs: number;
  results: { won: number; lost: number; voided: number };
  decisions: number;
  collect: { usd: number; positions: number };
}

/** The summary the server gave once, kept for this page's life until it is dismissed or acted on. */
let away: AwaySummary | null = null;
const listeners = new Set<() => void>();
const awayStore = {
  set(next: AwaySummary | null) {
    away = next;
    for (const listen of listeners) listen();
  },
  subscribe(listen: () => void) {
    listeners.add(listen);
    return () => listeners.delete(listen);
  },
  get: () => away,
};

const kindOf = (account: ActiveAccount) =>
  account.source === "test" ? "test" : account.source === "injected" ? "evm" : "native";

/**
 * The page tells the server its owner is here, once a minute while it is visible: the worker sends no result push to
 * someone on the site, and the first visit after 8 h or more brings "While you were away", once. Signed-in owners only
 * (the visit is written against their account).
 */
export function Presence() {
  const { active } = useConnections();
  const { network } = useDeviceSettings();
  const owner = useOwner(active, network);
  const accountId = active?.accountId ?? null;
  const kind = active ? kindOf(active) : null;
  const signedIn = owner.signedIn;

  useEffect(() => {
    if (!signedIn || !accountId || !kind) return;
    let stopped = false;
    const beat = async () => {
      if (document.visibilityState !== "visible") return;
      const response = await fetch("/api/me/seen", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ net: network, account: accountId, kind }),
      }).catch(() => null);
      if (stopped || !response?.ok) return;
      const body = (await response.json().catch(() => ({}))) as { away?: AwaySummary | null };
      if (body.away) awayStore.set(body.away);
    };
    void beat();
    const timer = window.setInterval(() => void beat(), BEAT_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void beat();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [signedIn, accountId, kind, network]);

  return <AwayCard network={network} />;
}

/** "While you were away": results, decisions and dollars to collect since the last visit, with Collect all. */
function AwayCard({ network }: { network: Network }) {
  const summary = useSyncExternalStore(awayStore.subscribe, awayStore.get, () => null);
  const clock = useClock();
  const money = useMoney();
  if (!summary) return null;
  const { won, lost, voided } = summary.results;
  const settled = won + lost + voided;
  const parts = [
    settled ? `${AWAY.resultsLabel(settled)} (${AWAY.results(won, lost, voided)})` : null,
    summary.decisions ? AWAY.decisions(summary.decisions) : null,
    summary.collect.usd > 0 ? AWAY.collect(money(formatUsd(summary.collect.usd))) : null,
  ].filter(Boolean);
  const close = () => awayStore.set(null);
  return (
    <section
      aria-label={AWAY.title}
      className="mx-auto mt-3 flex max-w-[1200px] items-start gap-3 px-4 sm:px-6"
      data-network={network}
    >
      <div className="flex flex-1 flex-wrap items-center justify-between gap-3 rounded-20 border border-surface3 bg-surface1 p-4 shadow-small">
        <div className="min-w-0">
          <p className="text-subheading-2 text-neutral1">{AWAY.title}</p>
          <p className="text-body-3 text-neutral2">
            {AWAY.since(clock.dateTime(summary.sinceMs))} · {parts.length ? parts.join(" · ") : AWAY.quiet}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {summary.collect.usd > 0 ? (
            <ButtonLink size="small" variant="branded" href="/portfolio?collect=all" onClick={close}>
              {AWAY.collectAll}
            </ButtonLink>
          ) : (
            <ButtonLink size="small" emphasis="secondary" href="/portfolio/activity" onClick={close}>
              {AWAY.seeActivity}
            </ButtonLink>
          )}
          <IconButton label={AWAY.dismiss} size="small" onClick={close}>
            <X />
          </IconButton>
        </div>
      </div>
    </section>
  );
}
