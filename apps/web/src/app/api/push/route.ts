import { schema } from "@kakehiki/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { owns } from "@/server/session";
import { parseNetwork } from "@/settings/device";

const noStore = { "Cache-Control": "no-store" };

/**
 * Web push for a signed-in owner's asks and alerts (S03). GET: the public VAPID key and, with `?endpoint=`, which
 * account this browser's subscription is for. POST: subscribe this browser for an account it is signed in as.
 * DELETE: stop this browser's pushes.
 */
export async function GET(request: Request): Promise<Response> {
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? null;
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  if (!endpoint) return Response.json({ publicKey, accounts: [] }, { headers: noStore });
  const rows = await db()
    .select({ net: schema.pushSubscriptions.net, account: schema.pushSubscriptions.account })
    .from(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.endpoint, endpoint));
  return Response.json({ publicKey, accounts: rows }, { headers: noStore });
}

const subscribeSchema = z.object({
  net: z.string(),
  account: z.string().regex(/^\d+\.\d+\.\d+$/),
  subscription: z.object({
    endpoint: z.string().url().max(1000),
    keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
  }),
});

export async function POST(request: Request): Promise<Response> {
  const parsed = subscribeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const net = parseNetwork(parsed.data.net);
  const owner = await owns(net, parsed.data.account);
  if (!owner) return Response.json({ error: "sign-in-needed" }, { status: 401, headers: noStore });
  const { endpoint, keys } = parsed.data.subscription;
  // One row per browser: its pushes go to the account it last turned them on for.
  await db()
    .insert(schema.pushSubscriptions)
    .values({ net, account: owner.accountId, endpoint, keys })
    .onConflictDoUpdate({
      target: schema.pushSubscriptions.endpoint,
      set: { net, account: owner.accountId, keys, lastError: null },
    });
  return Response.json({ ok: true }, { headers: noStore });
}

const unsubscribeSchema = z.object({ endpoint: z.string().max(1000) });

export async function DELETE(request: Request): Promise<Response> {
  const parsed = unsubscribeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  await db()
    .delete(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.endpoint, parsed.data.endpoint));
  return Response.json({ ok: true }, { headers: noStore });
}
