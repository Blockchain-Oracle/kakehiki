import { pricePointsSince } from "@kakehiki/db";
import { db } from "@/server/db";
import { type LiveEvent, type LivePoint, liveHub, toDollars } from "@/server/live-hub";
import { parseNetwork } from "@/settings/device";

/** A fresh page gets the last few seconds; a reconnect gets every second it missed, up to this far back. */
const SNAPSHOT_MS = 10_000;
const BACKFILL_MAX_MS = 5 * 60_000;
/** A comment line now and then keeps proxies from closing a quiet stream. */
const HEARTBEAT_MS = 15_000;
/** How long the browser waits before reconnecting by itself (the page's own backoff takes over after errors). */
const RETRY_MS = 5_000;

/**
 * The live stream for one network (Server-Sent Events): a snapshot first (the newest seconds, or everything since the
 * page's cursor, and the market status), then each oracle second, each committed page of chain events and each new
 * status row as they happen. The cursor is the last second the page has (`Last-Event-ID`, or `?since=` when the page
 * reopens the stream itself), so a dropped connection loses nothing it can't backfill.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const net = parseNetwork(url.searchParams.get("net"));
  const cursor = Number(request.headers.get("last-event-id") ?? url.searchParams.get("since") ?? Number.NaN);
  const hub = liveHub();
  const encoder = new TextEncoder();

  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      let lastMs = Number.isFinite(cursor) ? cursor : 0;
      const write = (text: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      const send = (event: string, data: unknown, id?: number) =>
        write(`${id ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

      // Subscribe before reading the snapshot, holding what arrives meanwhile, so nothing falls between the two.
      const held: LiveEvent[] = [];
      let ready = false;
      const forward = (event: LiveEvent) => {
        if (event.kind === "prices") {
          const fresh = event.points.filter((p) => p[1] > lastMs - 1);
          if (fresh.length === 0) return;
          lastMs = Math.max(lastMs, ...fresh.map((p) => p[1]));
          send("prices", fresh, lastMs);
        } else if (event.kind === "chain") send("chain", event.notice);
        else if (event.kind === "status") send("status", { status: event.status, atMs: event.atMs });
        else send("resync", {});
      };
      const unsubscribe = hub.subscribe(net, (event) => (ready ? forward(event) : held.push(event)));
      const heartbeat = setInterval(() => write(`: ${Date.now()}\n\n`), HEARTBEAT_MS);
      cleanup = () => {
        if (!open) return;
        open = false;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed by the client
        }
      };
      request.signal.addEventListener("abort", cleanup);

      write(`retry: ${RETRY_MS}\n\n`);
      try {
        const now = Date.now();
        const backfill = lastMs > 0 && now - lastMs < BACKFILL_MAX_MS;
        const from = backfill ? lastMs + 1 : now - SNAPSHOT_MS;
        const [rows, status] = await Promise.all([pricePointsSince(db(), net, from), hub.status(net)]);
        const points: LivePoint[] = rows.map((r) => [r.asset, r.ms, toDollars(r.price, r.decimals)]);
        for (const p of points) lastMs = Math.max(lastMs, p[1]);
        send("snapshot", { net, now, backfill, points, status }, lastMs || undefined);
      } catch (error) {
        console.error("[live] snapshot failed:", error instanceof Error ? error.message : error);
        send("snapshot", { net, now: Date.now(), backfill: false, points: [], status: null });
      }
      ready = true;
      for (const event of held.splice(0)) forward(event);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      // no-transform keeps compression (and so buffering) off; the proxy is told not to buffer either.
      "Cache-Control": "no-cache, no-transform",
      "Content-Encoding": "none",
      "X-Accel-Buffering": "no",
    },
  });
}
