import { ASSETS, type Asset, type MarketStatusData, type Network } from "@kakehiki/core";
import {
  CHAIN_CHANNEL,
  type ChainNotice,
  type Listener,
  listen,
  PRICES_CHANNEL,
  readMarketStatus,
} from "@kakehiki/db";
import { db } from "./db";

/** One oracle second as the stream sends it: asset, unix ms, price in dollars. */
export type LivePoint = [asset: Asset, ms: number, price: number];

/** The market status as pages see it: everything but the contract addresses, which never change mid-session. */
export type LiveStatus = Omit<MarketStatusData, "contracts">;

export type LiveEvent =
  | { kind: "prices"; points: LivePoint[] }
  | { kind: "chain"; notice: Omit<ChainNotice, "net"> }
  | { kind: "status"; status: LiveStatus; atMs: number }
  /** The listener came back after a drop: what was sent meanwhile is lost, so pages read afresh. */
  | { kind: "resync" };

type Subscriber = (event: LiveEvent) => void;

/** The worker writes status every 5 s; reading it every 2 s puts a change on screen within about 2 s of it. */
const STATUS_POLL_MS = 2_000;
/** The listener stays a while after the last page leaves, so a reload or a quick hop doesn't reconnect it. */
const LINGER_MS = 30_000;

const ASSET_SET: ReadonlySet<string> = new Set(ASSETS);

/** A price notice from the poller (`savePrices`): `[{ net, asset, ms, price, dec }]`. */
interface PriceNotice {
  net: Network;
  asset: string;
  ms: number;
  price: string;
  dec: number;
}

export function toDollars(price: string, decimals: number): number {
  return Number(price) / 10 ** decimals;
}

function stripContracts(data: MarketStatusData): LiveStatus {
  const { contracts: _contracts, ...rest } = data;
  return rest;
}

/**
 * The server's one ear on the database for live pages: a dedicated LISTEN connection for prices (the poller's
 * `pg_notify` every second) and chain events (the indexer's after each committed page), and a light poll of the
 * status row while anyone listens. Every open tab's stream subscribes here, so a thousand tabs cost one connection.
 */
class LiveHub {
  private readonly subscribers = new Map<Network, Set<Subscriber>>();
  private listener: Listener | null = null;
  private statusTimer: ReturnType<typeof setInterval> | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly statuses = new Map<Network, { status: LiveStatus; atMs: number }>();
  private connectedOnce = false;

  subscribe(net: Network, subscriber: Subscriber): () => void {
    let set = this.subscribers.get(net);
    if (!set) {
      set = new Set();
      this.subscribers.set(net, set);
    }
    set.add(subscriber);
    this.start();
    return () => {
      set.delete(subscriber);
      if (this.count() === 0) this.scheduleStop();
    };
  }

  /**
   * The newest status row for a network: from the poll's memory while the poll keeps it fresh (someone streams that
   * network), otherwise read now. The poll skips a network nobody streams, so its memory would otherwise go stale.
   */
  async status(net: Network): Promise<{ status: LiveStatus; atMs: number } | null> {
    const known = this.statuses.get(net);
    const polled = this.statusTimer !== null && (this.subscribers.get(net)?.size ?? 0) > 0;
    if (known && polled) return known;
    const row = await readMarketStatus(db(), net);
    if (!row) return null;
    const fresh = { status: stripContracts(row.data), atMs: row.updatedAtMs };
    this.statuses.set(net, fresh);
    return fresh;
  }

  private count(): number {
    let n = 0;
    for (const set of this.subscribers.values()) n += set.size;
    return n;
  }

  private emit(net: Network, event: LiveEvent): void {
    const set = this.subscribers.get(net);
    if (!set) return;
    for (const subscriber of set) {
      try {
        subscriber(event);
      } catch (error) {
        console.error("[live] subscriber failed:", error);
      }
    }
  }

  private emitAll(event: LiveEvent): void {
    for (const net of this.subscribers.keys()) this.emit(net, event);
  }

  private start(): void {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    if (!this.listener) {
      const url = process.env.DATABASE_URL;
      if (!url) throw new Error("DATABASE_URL is not set");
      this.listener = listen(
        url,
        [PRICES_CHANNEL, CHAIN_CHANNEL],
        (channel, payload) => this.onNotify(channel, payload),
        (connected) => {
          if (!connected) return;
          // A reconnect (not the first connect) may have missed notices: pages read afresh.
          if (this.connectedOnce) this.emitAll({ kind: "resync" });
          this.connectedOnce = true;
        },
      );
    }
    if (!this.statusTimer) {
      this.statusTimer = setInterval(() => void this.pollStatus(), STATUS_POLL_MS);
    }
  }

  private scheduleStop(): void {
    if (this.stopTimer) return;
    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      if (this.count() > 0) return;
      if (this.statusTimer) clearInterval(this.statusTimer);
      this.statusTimer = null;
      this.statuses.clear();
      const listener = this.listener;
      this.listener = null;
      this.connectedOnce = false;
      void listener?.close();
    }, LINGER_MS);
  }

  private onNotify(channel: string, payload: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    if (channel === PRICES_CHANNEL && Array.isArray(parsed)) {
      const byNet = new Map<Network, LivePoint[]>();
      for (const n of parsed as PriceNotice[]) {
        if (!ASSET_SET.has(n.asset) || !Number.isFinite(n.ms)) continue;
        const points = byNet.get(n.net) ?? [];
        points.push([n.asset as Asset, n.ms, toDollars(n.price, n.dec)]);
        byNet.set(n.net, points);
      }
      for (const [net, points] of byNet) this.emit(net, { kind: "prices", points });
      return;
    }
    if (channel === CHAIN_CHANNEL && parsed && typeof parsed === "object") {
      const { net, ...notice } = parsed as ChainNotice;
      this.emit(net, { kind: "chain", notice });
    }
  }

  private async pollStatus(): Promise<void> {
    for (const net of this.subscribers.keys()) {
      if ((this.subscribers.get(net)?.size ?? 0) === 0) continue;
      try {
        const row = await readMarketStatus(db(), net);
        if (!row) continue;
        const known = this.statuses.get(net);
        if (known && known.atMs >= row.updatedAtMs) continue;
        const fresh = { status: stripContracts(row.data), atMs: row.updatedAtMs };
        this.statuses.set(net, fresh);
        this.emit(net, { kind: "status", ...fresh });
      } catch (error) {
        console.error("[live] status read failed:", error instanceof Error ? error.message : error);
      }
    }
  }
}

const holder = globalThis as unknown as { kakehikiLiveHub?: LiveHub };

/** The process's one hub, kept across hot reloads in development. */
export function liveHub(): LiveHub {
  holder.kakehikiLiveHub ??= new LiveHub();
  return holder.kakehikiLiveHub;
}
