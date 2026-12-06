"use client";

import { condition, type Network } from "@kakehiki/core";
import { useEffect, useRef } from "react";
import { useClock } from "@/clock/use-clock";
import { CALLS, FLOW, MARKETS } from "@/copy/web";
import { playWin } from "@/live/sound";
import { useDeviceSettings } from "@/settings/store";
import { notify } from "@/shell/alerts";
import { useAccountSnapshot, useConnections } from "@/wallet/active-account";
import { hashscanTx } from "@/wallet/sign";
import { AssetLogo } from "./asset-logo";
import { formatUsdc } from "./format";
import { seriesHref } from "./model";
import { PAY_CODE, positionState, sweepAtMs } from "./position-model";
import { type MyPosition, ownersOf, useMyCalls } from "./use-my-calls";

/** A result older than this when first seen is history, not news: it's marked said without a toast. */
const NEWS_MS = 10 * 60_000;
const KEEP = 300;
const storeKey = (net: Network) => `kakehiki-results-said:${net}`;

function readSaid(net: Network): Set<number> {
  try {
    const raw = window.localStorage.getItem(storeKey(net));
    return new Set(raw ? (JSON.parse(raw) as number[]) : []);
  } catch {
    return new Set();
  }
}

function writeSaid(net: Network, said: Set<number>): void {
  try {
    window.localStorage.setItem(storeKey(net), JSON.stringify([...said].slice(-KEEP)));
  } catch {
    // Private mode or a full store: at worst a result is said twice.
  }
}

/** When the position's result became known: its round's finish, else when it was entered. */
function resultAtMs(p: MyPosition): number {
  return p.round.finishedAtMs ?? p.enteredAtMs;
}

/**
 * Says each of your results once, wherever you are (flows/trade.md "Notifications"): won (with the win sound when
 * Sounds is on) and paid or to collect, lost, voided with when the refund runs, a payment waiting. Results this
 * device already said, in this tab or another, stay quiet; ones that landed while no tab was open toast on the next
 * visit if they're under ten minutes old.
 */
export function CallResults() {
  const clock = useClock();
  const { network: net } = useDeviceSettings();
  const { active } = useConnections();
  const snapshot = useAccountSnapshot(active).data;
  const owners = ownersOf(active, snapshot);
  const calls = useMyCalls(net, owners);
  const saidRef = useRef<{ net: Network; set: Set<number> } | null>(null);

  useEffect(() => {
    const positions = calls.data?.positions;
    if (!positions) return;
    if (saidRef.current?.net !== net) saidRef.current = { net, set: readSaid(net) };
    const said = saidRef.current.set;
    const now = Date.now();
    let changed = false;
    for (const p of positions) {
      if (said.has(p.id)) continue;
      const state = positionState(p, now);
      if (["next", "live", "selling", "waiting", "stuck", "sold"].includes(state.kind)) continue;
      said.add(p.id);
      changed = true;
      if (now - resultAtMs(p) > NEWS_MS) continue;
      const side = p.side === "up" ? MARKETS.up : MARKETS.down;
      const window = clock.window(p.startMs, p.endMs);
      const icon = <AssetLogo asset={p.asset} className="size-5" />;
      const href = seriesHref(p.asset, p.cadence);
      const link = p.round.finishedTx
        ? { label: FLOW.onHashScan, url: hashscanTx(net, p.round.finishedTx) }
        : undefined;
      switch (state.kind) {
        case "won":
          notify({
            title: CALLS.wonTitle(side, p.asset, window),
            body: state.paying
              ? CALLS.paying(formatUsdc(state.amount))
              : CALLS.wonBody(formatUsdc(state.amount), state.paid),
            href,
            external: link,
            icon,
          });
          playWin();
          break;
        case "claimable":
          notify({
            title: CALLS.wonTitle(side, p.asset, window),
            body: condition(state.code === PAY_CODE.frozen ? "payout-frozen" : "payout-unassociated", net)
              .copy,
            href,
            icon,
          });
          playWin();
          break;
        case "lost":
          notify({
            title: CALLS.lostTitle(side, p.asset, window),
            body: CALLS.lostBody(formatUsdc(BigInt(p.stake))),
            href,
            external: link,
            icon,
          });
          break;
        case "voided":
          notify({
            title: CALLS.voidedTitle(p.asset, window),
            body: condition("round-voided-unrefunded", net, {
              amount: formatUsdc(state.amount),
              time: clock.clock(sweepAtMs(p.endMs)),
            }).copy,
            href,
            icon,
          });
          break;
        case "refunded":
          notify({
            title: CALLS.voidedTitle(p.asset, window),
            body: CALLS.refunded(formatUsdc(state.amount)),
            href,
            external: link,
            icon,
          });
          break;
      }
    }
    if (changed) writeSaid(net, said);
  }, [calls.data, net, clock]);

  return null;
}
