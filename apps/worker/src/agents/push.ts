import { inQuietHours, type Network, type PushDevice, type PushKind, type PushMessage } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { and, eq, sql } from "drizzle-orm";
import { sendNotification, setVapidDetails } from "web-push";

/**
 * Web push to an owner's devices (A1). Each device subscribed while signed in as that account gets the kinds it left
 * on, written for it (its network tag, Hide amounts, clock); in its quiet hours a push arrives silently unless it is
 * critical. Every event has a key: one already in `push_sent` is never sent again (one message per event per
 * cool-down, across restarts). A device the push service says is gone (404, 410) is dropped.
 */
export class Pusher {
  lastError: string | null = null;
  private readonly ready: boolean;

  constructor(private readonly db: Db) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;
    this.ready = !!(publicKey && privateKey && subject);
    if (this.ready) setVapidDetails(subject as string, publicKey as string, privateKey as string);
    else console.warn("[push] VAPID_* not set: no web push");
  }

  /**
   * Sends one event to an account's devices that take this kind, once: `key` names the event (and its cool-down
   * window). Returns the devices reached; 0 when the key was already sent or nobody takes the kind.
   */
  async send(
    net: Network,
    account: string,
    kind: PushKind,
    key: string,
    build: (device: PushDevice) => PushMessage,
  ): Promise<number> {
    if (!this.ready) return 0;
    const subs = await this.db
      .select()
      .from(schema.pushSubscriptions)
      .where(
        and(
          eq(schema.pushSubscriptions.net, net),
          eq(schema.pushSubscriptions.account, account),
          sql`${kind} = any(${schema.pushSubscriptions.kinds})`,
        ),
      );
    if (subs.length === 0) return 0;
    // Claim the event before sending: a second worker tick, or a restart mid-send, finds it taken.
    const claimed = await this.db
      .insert(schema.pushSent)
      .values({ key: `${net}:${key}`, net, account, kind })
      .onConflictDoNothing()
      .returning({ key: schema.pushSent.key });
    if (claimed.length === 0) return 0;
    const nowMs = Date.now();
    let sent = 0;
    let failed = 0;
    for (const sub of subs) {
      const device: PushDevice = { net, hideAmounts: sub.hideAmounts, tz: sub.tz };
      const built = build(device);
      // Every push names its network, so a Testnet push opened while the app is on Mainnet offers the switch.
      const [path = "/", hash] = built.url.split("#");
      const url = `${path}${path.includes("?") ? "&" : "?"}network=${net}${hash ? `#${hash}` : ""}`;
      const message = { ...built, url };
      const silent = !message.critical && sub.quiet && inQuietHours(device, nowMs);
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          JSON.stringify({ ...message, silent, kind }),
          {
            TTL: message.critical || kind === "asks" ? 600 : 6 * 3600,
            urgency: message.critical || kind === "asks" ? "high" : "normal",
          },
        );
        sent += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await this.db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, sub.id));
          continue;
        }
        failed += 1;
        this.lastError = `${status ?? ""} ${error instanceof Error ? error.message : String(error)}`.trim();
        await this.db
          .update(schema.pushSubscriptions)
          .set({ lastError: this.lastError.slice(0, 300) })
          .where(eq(schema.pushSubscriptions.id, sub.id));
      }
    }
    // No device took it and some failed (the push service was down, a 429): free the event so the next tick retries.
    if (sent === 0 && failed > 0) {
      await this.db.delete(schema.pushSent).where(eq(schema.pushSent.key, `${net}:${key}`));
      return 0;
    }
    await this.db
      .update(schema.pushSent)
      .set({ devices: sent })
      .where(eq(schema.pushSent.key, `${net}:${key}`));
    return sent;
  }
}
