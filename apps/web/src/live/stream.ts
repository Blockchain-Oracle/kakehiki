"use client";

import type { Asset, Network } from "@kakehiki/core";
import type { ChainNotice } from "@kakehiki/db";
import { useEffect, useSyncExternalStore } from "react";
import type { LivePoint, LiveStatus } from "@/server/live-hub";

/** Where the stream is: opening, live, waiting to retry after an error, or paused while the tab is hidden. */
export type Connection = "connecting" | "live" | "retrying" | "paused";

export interface LivePrice {
  price: number;
  ms: number;
}

/** What pages draw from: committed at most every 200 ms, so a busy second is one render, not three. */
export interface LiveView {
  net: Network | null;
  connection: Connection;
  /** When the stream last delivered anything (a price, a status, a snapshot). */
  heardAt: number;
  prices: Partial<Record<Asset, LivePrice>>;
  status: LiveStatus | null;
  /** When the worker wrote that status. */
  statusAt: number | null;
}

export type ChainEvent = Omit<ChainNotice, "net">;

const COMMIT_MS = 200;
/** Thirty minutes of seconds per asset: the longest round plus its lead-in, for every chart on the page. */
const KEEP_MS = 30 * 60_000;
/** A page that unmounts and another that mounts right after (navigation) share one connection. */
const LINGER_MS = 5_000;
/** A hidden tab lets go of its connection after a minute and backfills when it's seen again. */
const HIDDEN_CLOSE_MS = 60_000;
/** After an error, wait 5 s, then longer, up to a minute. */
const BACKOFF_MS = [5_000, 10_000, 20_000, 40_000, 60_000] as const;
/** The server backfills up to five minutes; a longer gap is read afresh. */
const BACKFILL_MS = 5 * 60_000;

const INITIAL: LiveView = {
  net: null,
  connection: "connecting",
  heardAt: 0,
  prices: {},
  status: null,
  statusAt: null,
};

interface Series {
  ms: number[];
  price: number[];
}

class LiveStream {
  private view: LiveView = INITIAL;
  private draft: LiveView = INITIAL;
  private readonly listeners = new Set<() => void>();
  private readonly series = new Map<Asset, Series>();
  private readonly chainListeners = new Set<(event: ChainEvent) => void>();
  private readonly resyncListeners = new Set<() => void>();
  private source: EventSource | null = null;
  private net: Network | null = null;
  private refs = 0;
  private lastMs = 0;
  private attempt = 0;
  private commitTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lingerTimer: ReturnType<typeof setTimeout> | null = null;
  private hiddenTimer: ReturnType<typeof setTimeout> | null = null;
  private visibilityBound = false;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): LiveView => this.view;
  getServerSnapshot = (): LiveView => INITIAL;

  /** A page that needs live data holds the stream for `net` while it's mounted. */
  acquire(net: Network): () => void {
    this.bindVisibility();
    if (this.lingerTimer) {
      clearTimeout(this.lingerTimer);
      this.lingerTimer = null;
    }
    if (this.net !== net) this.switchTo(net);
    this.refs += 1;
    if (!this.source && !this.retryTimer && !document.hidden) this.open();
    return () => {
      this.refs -= 1;
      if (this.refs > 0) return;
      this.lingerTimer = setTimeout(() => {
        this.lingerTimer = null;
        if (this.refs === 0) this.close("paused");
      }, LINGER_MS);
    };
  }

  /** Seconds for a chart, oldest first. Read on each frame; never copied. */
  points(asset: Asset): Readonly<Series> {
    return this.series.get(asset) ?? { ms: [], price: [] };
  }

  /** Adds seconds the page read elsewhere (the board's first paint, a chart's own history), merged in order. */
  seed(net: Network, points: readonly LivePoint[]): void {
    if (this.net !== null && this.net !== net) return;
    // The first page to seed claims the network for the view too, so `acquire` finds it set and keeps the seconds.
    if (this.net === null) this.switchTo(net);
    this.add(points);
    this.scheduleCommit();
  }

  onChain(listener: (event: ChainEvent) => void): () => void {
    this.chainListeners.add(listener);
    return () => this.chainListeners.delete(listener);
  }

  /** Called when the stream may have missed something (a long gap, the server's listener reconnecting). */
  onResync(listener: () => void): () => void {
    this.resyncListeners.add(listener);
    return () => this.resyncListeners.delete(listener);
  }

  /** "Retry" on a stale line: try now instead of waiting out the backoff. */
  retry(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.attempt = 0;
    if (!this.source && this.net) this.open();
  }

  private switchTo(net: Network): void {
    this.close("connecting");
    this.net = net;
    this.series.clear();
    this.lastMs = 0;
    this.attempt = 0;
    this.draft = { ...INITIAL, net };
    this.commitNow();
  }

  private open(): void {
    const net = this.net;
    if (!net) return;
    const gap = this.lastMs > 0 ? Date.now() - this.lastMs : 0;
    const since = this.lastMs > 0 && gap < BACKFILL_MS ? `&since=${this.lastMs}` : "";
    const source = new EventSource(`/api/live?net=${net}${since}`);
    this.source = source;
    this.draft = { ...this.draft, connection: this.draft.heardAt ? this.draft.connection : "connecting" };
    if (this.lastMs > 0 && gap >= BACKFILL_MS) this.emitResync();

    source.addEventListener("snapshot", (event) => {
      const data = JSON.parse((event as MessageEvent<string>).data) as {
        points: LivePoint[];
        status: { status: LiveStatus; atMs: number } | null;
      };
      this.attempt = 0;
      this.add(data.points);
      this.draft = {
        ...this.draft,
        connection: "live",
        heardAt: Date.now(),
        ...(data.status ? { status: data.status.status, statusAt: data.status.atMs } : {}),
      };
      this.commitNow();
    });
    source.addEventListener("prices", (event) => {
      this.add(JSON.parse((event as MessageEvent<string>).data) as LivePoint[]);
      this.draft = { ...this.draft, connection: "live", heardAt: Date.now() };
      this.scheduleCommit();
    });
    source.addEventListener("status", (event) => {
      const data = JSON.parse((event as MessageEvent<string>).data) as { status: LiveStatus; atMs: number };
      this.draft = { ...this.draft, status: data.status, statusAt: data.atMs, heardAt: Date.now() };
      this.scheduleCommit();
    });
    source.addEventListener("chain", (event) => {
      const notice = JSON.parse((event as MessageEvent<string>).data) as ChainEvent;
      for (const listener of this.chainListeners) listener(notice);
    });
    source.addEventListener("resync", () => this.emitResync());
    source.addEventListener("error", () => {
      // Our own backoff, not the browser's: close, say so, try again in 5 s, then longer.
      this.close("retrying");
      const wait = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)];
      this.attempt += 1;
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        if (this.refs > 0 && !document.hidden) this.open();
      }, wait);
    });
  }

  private close(connection: Connection): void {
    this.source?.close();
    this.source = null;
    if (connection !== "retrying" && this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.draft = { ...this.draft, connection };
    this.commitNow();
  }

  private emitResync(): void {
    for (const listener of this.resyncListeners) listener();
  }

  private add(points: readonly LivePoint[]): void {
    let latest = this.draft.prices;
    let changed = false;
    for (const [asset, ms, price] of points) {
      let s = this.series.get(asset);
      if (!s) {
        s = { ms: [], price: [] };
        this.series.set(asset, s);
      }
      const last = s.ms.length > 0 ? (s.ms[s.ms.length - 1] as number) : -1;
      if (ms > last) {
        s.ms.push(ms);
        s.price.push(price);
      } else if (!s.ms.includes(ms)) {
        // An older second (a seed or a backfill): put it in its place.
        let i = s.ms.length;
        while (i > 0 && (s.ms[i - 1] as number) > ms) i -= 1;
        s.ms.splice(i, 0, ms);
        s.price.splice(i, 0, price);
      }
      this.lastMs = Math.max(this.lastMs, ms);
      const known = latest[asset];
      if (!known || ms >= known.ms) {
        if (!changed) latest = { ...latest };
        latest[asset] = { price, ms };
        changed = true;
      }
    }
    const cutoff = this.lastMs - KEEP_MS;
    for (const s of this.series.values()) {
      let drop = 0;
      while (drop < s.ms.length && (s.ms[drop] as number) < cutoff) drop += 1;
      if (drop > 0) {
        s.ms.splice(0, drop);
        s.price.splice(0, drop);
      }
    }
    if (changed) this.draft = { ...this.draft, prices: latest };
  }

  private scheduleCommit(): void {
    if (this.commitTimer) return;
    this.commitTimer = setTimeout(() => {
      this.commitTimer = null;
      this.commitNow();
    }, COMMIT_MS);
  }

  private commitNow(): void {
    if (this.commitTimer) {
      clearTimeout(this.commitTimer);
      this.commitTimer = null;
    }
    if (this.view === this.draft) return;
    this.view = this.draft;
    for (const listener of this.listeners) listener();
  }

  private bindVisibility(): void {
    if (this.visibilityBound || typeof document === "undefined") return;
    this.visibilityBound = true;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.hiddenTimer = setTimeout(() => {
          this.hiddenTimer = null;
          if (document.hidden) this.close("paused");
        }, HIDDEN_CLOSE_MS);
        return;
      }
      if (this.hiddenTimer) {
        clearTimeout(this.hiddenTimer);
        this.hiddenTimer = null;
      }
      if (this.refs > 0 && !this.source && !this.retryTimer) this.open();
    });
  }
}

const holder = globalThis as unknown as { kakehikiLive?: LiveStream };

/** The tab's one stream. */
export function liveStream(): LiveStream {
  holder.kakehikiLive ??= new LiveStream();
  return holder.kakehikiLive;
}

/** Live prices and market status for `net`, holding the stream while the component is mounted. */
export function useLive(net: Network): LiveView {
  const stream = liveStream();
  useEffect(() => stream.acquire(net), [stream, net]);
  return useSyncExternalStore(stream.subscribe, stream.getSnapshot, stream.getServerSnapshot);
}

/** A chain event (an entry, a fill, a settlement) on this network, as soon as the indexer has committed it. */
export function useChainEvents(listener: (event: ChainEvent) => void): void {
  useEffect(() => liveStream().onChain(listener), [listener]);
}
