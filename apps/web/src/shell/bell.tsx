"use client";

import { Bell as BellIcon, BellOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useMyAgents } from "@/agents/api";
import { useClock } from "@/clock/use-clock";
import { BELL } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { Dropdown } from "@/kit/dropdown";
import { IconButton } from "@/kit/icon-button";
import { useNow } from "@/live/clock";
import { useDeviceSettings } from "@/settings/store";
import { useConnections } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";
import { type Alert, alerts, useAlerts } from "./alerts";

/**
 * The bell: every alert, newest first, each opening its thing. An unread count on the bell; "Pause alerts 15 min"
 * quiets the toasts (not the list, and never a risk warning).
 */
export function Bell() {
  const clock = useClock();
  const [open, setOpen] = useState(false);
  const { alerts: list, pausedUntil } = useAlerts();
  const nowMs = useNow(0);
  const asks = useWaitingAsks(nowMs);
  const unread = list.filter((alert) => !alert.read).length + asks.length;
  const paused = pausedUntil > 0;

  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      title={BELL.title}
      className="w-[360px] overflow-hidden"
      trigger={
        <IconButton label={unread > 0 ? BELL.labelUnread(unread) : BELL.label}>
          {paused ? <BellOff /> : <BellIcon />}
          {unread > 0 ? (
            <span className="absolute top-2 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent1 px-1 text-body-5 font-medium text-white md:top-1.5 md:right-1.5">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </IconButton>
      }
    >
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2 max-md:px-0 max-md:pt-0">
        <h2 className="text-subheading-1">{BELL.title}</h2>
        {unread > 0 ? (
          <Button size="xsmall" emphasis="text" onClick={() => alerts.markAllRead()}>
            {BELL.markAllRead}
          </Button>
        ) : null}
      </div>

      {asks.length > 0 ? (
        <section className="px-2 pb-2 max-md:px-0" aria-label={BELL.waiting}>
          <h3 className="px-2 pt-1 pb-1 text-body-4 text-neutral2">{BELL.waiting}</h3>
          <ul>
            {asks.map((ask) => (
              <li key={ask.id}>
                <Link
                  href={`/agents/${ask.agentId}`}
                  onClick={() => setOpen(false)}
                  className="flex w-full gap-3 rounded-16 px-2 py-3 text-left hover:bg-surface1-hovered dark:hover:bg-surface2"
                >
                  <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body-2 text-neutral1">{BELL.askTitle(ask.agentName)}</span>
                    <span className="block text-body-3 text-neutral2">{ask.summary}</span>
                    <span className="block pt-1 text-body-4 text-neutral2">
                      {BELL.askLeft(secondsLeft(ask.expiresAtMs, nowMs))}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {list.length === 0 && asks.length > 0 ? null : list.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-8 text-center">
          <span className="flex size-12 items-center justify-center rounded-12 bg-surface2 text-neutral2 [&_svg]:size-6">
            <BellIcon />
          </span>
          <p className="text-body-2 text-neutral1">{BELL.emptyTitle}</p>
          <p className="max-w-64 text-body-3 text-neutral2">{BELL.emptyBody}</p>
        </div>
      ) : (
        <ul className="max-h-[420px] overflow-y-auto px-2 max-md:px-0">
          {list.map((alert) => (
            <li key={alert.id}>
              <AlertRow alert={alert} onOpen={() => setOpen(false)} />
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex items-center justify-between gap-3 border-t border-surface3 px-4 py-3 max-md:px-0">
        {paused ? (
          <>
            <p className="text-body-3 text-neutral2">
              {BELL.pausedUntil(clock.time(pausedUntil))}
              <span className="block text-body-4">{BELL.pausedNote}</span>
            </p>
            <Button size="xsmall" emphasis="secondary" onClick={() => alerts.resume()}>
              {BELL.resume}
            </Button>
          </>
        ) : (
          <Button size="xsmall" emphasis="text" className="-ml-3" onClick={() => alerts.pause()}>
            <BellOff />
            {BELL.pause}
          </Button>
        )}
      </div>
    </Dropdown>
  );
}

/** Time left to answer, as "2 min 05 s" or "40 s". */
function secondsLeft(atMs: number, nowMs: number): string {
  const s = nowMs === 0 ? 0 : Math.max(0, Math.round((atMs - nowMs) / 1000));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m} min ${String(s % 60).padStart(2, "0")} s` : `${s} s`;
}

/** Asks from the signed-in owner's agents that still wait for an answer (the bell reads them from the server). */
function useWaitingAsks(now: number) {
  const settings = useDeviceSettings();
  const { active } = useConnections();
  const owner = useOwner(active, settings.network);
  const mine = useMyAgents(settings.network, owner.signedIn);
  return (mine.data?.asks ?? []).filter((a) => a.state === "waiting" && a.expiresAtMs > now);
}

function AlertRow({ alert, onOpen }: { alert: Alert; onOpen: () => void }) {
  const clock = useClock();
  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          "mt-1.5 size-2 shrink-0 rounded-full",
          alert.read ? "bg-transparent" : alert.critical ? "bg-critical" : "bg-accent1",
        )}
      />
      <span className="min-w-0 flex-1">
        <span className={cn("block text-body-2", alert.critical ? "text-critical" : "text-neutral1")}>
          {alert.title}
        </span>
        {alert.body ? <span className="block text-body-3 text-neutral2">{alert.body}</span> : null}
        <span className="block pt-1 text-body-4 text-neutral2">{clock.time(alert.at)}</span>
      </span>
    </>
  );
  const rowClass =
    "flex w-full gap-3 rounded-16 px-2 py-3 text-left hover:bg-surface1-hovered dark:hover:bg-surface2";
  const open = () => {
    alerts.markRead(alert.id);
    onOpen();
  };
  return alert.href ? (
    <Link href={alert.href} className={rowClass} onClick={open}>
      {body}
    </Link>
  ) : (
    <button type="button" className={rowClass} onClick={() => alerts.markRead(alert.id)}>
      {body}
    </button>
  );
}
