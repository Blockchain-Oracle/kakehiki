import { Client } from "pg";

const FIRST_RETRY_MS = 1_000;
const MOST_RETRY_MS = 30_000;

export interface Listener {
  close(): Promise<void>;
}

/**
 * A dedicated connection that LISTENs on `channels` and hands each notification to `onNotify`. A pool can't hold a
 * LISTEN (its connections are lent out and given back), so this is its own client. After a drop it reconnects with
 * backoff; notifications sent while it was away are lost, so `onState(true)` after a reconnect is the caller's cue to
 * read what it missed.
 */
export function listen(
  connectionString: string,
  channels: readonly string[],
  onNotify: (channel: string, payload: string) => void,
  onState?: (connected: boolean) => void,
): Listener {
  let client: Client | null = null;
  let closed = false;
  let retryMs = FIRST_RETRY_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const retry = () => {
    if (closed || timer) return;
    timer = setTimeout(() => {
      timer = null;
      void connect();
    }, retryMs);
    retryMs = Math.min(retryMs * 2, MOST_RETRY_MS);
  };

  const lost = (current: Client) => {
    if (client !== current) return;
    client = null;
    current.removeAllListeners();
    current.end().catch(() => null);
    onState?.(false);
    retry();
  };

  async function connect(): Promise<void> {
    const next = new Client({ connectionString, keepAlive: true });
    next.on("notification", (message) => {
      if (message.payload !== undefined) onNotify(message.channel, message.payload);
    });
    next.on("error", (error) => {
      console.error("[listen] connection lost:", error.message);
      lost(next);
    });
    next.on("end", () => lost(next));
    try {
      await next.connect();
      for (const channel of channels) await next.query(`LISTEN ${quoteIdent(channel)}`);
    } catch (error) {
      console.error("[listen] couldn't listen:", error instanceof Error ? error.message : error);
      next.removeAllListeners();
      next.end().catch(() => null);
      retry();
      return;
    }
    if (closed) {
      await next.end().catch(() => null);
      return;
    }
    client = next;
    retryMs = FIRST_RETRY_MS;
    onState?.(true);
  }

  void connect();

  return {
    async close() {
      closed = true;
      if (timer) clearTimeout(timer);
      const current = client;
      client = null;
      if (current) {
        current.removeAllListeners();
        await current.end().catch(() => null);
      }
    },
  };
}

/** Channel names are ours, but quoted anyway: LISTEN takes an identifier, not a parameter. */
function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}
