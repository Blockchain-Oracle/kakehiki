import type { Network } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { and, eq, sql } from "drizzle-orm";
import { sendNotification, setVapidDetails } from "web-push";

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag?: string;
  ask?: { agentId: string; askId: string };
}

/**
 * Web push to an owner's browsers (S03: an ask is time-critical). Each browser subscribed while signed in as that
 * account gets it; one the push service says is gone (404, 410) is dropped, any other failure is kept on its row.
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

  async send(net: Network, account: string, kind: "asks" | "blocked", message: PushMessage): Promise<number> {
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
    let sent = 0;
    for (const sub of subs) {
      try {
        await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(message), {
          TTL: 600,
          urgency: kind === "asks" ? "high" : "normal",
        });
        sent += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await this.db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, sub.id));
          continue;
        }
        this.lastError = `${status ?? ""} ${error instanceof Error ? error.message : String(error)}`.trim();
        await this.db
          .update(schema.pushSubscriptions)
          .set({ lastError: this.lastError.slice(0, 300) })
          .where(eq(schema.pushSubscriptions.id, sub.id));
      }
    }
    return sent;
  }
}
