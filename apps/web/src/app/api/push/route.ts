import { PUSH_DEFAULT_KINDS, PUSH_KINDS } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { owns } from "@/server/session";
import { parseNetwork } from "@/settings/device";

const noStore = { "Cache-Control": "no-store" };

/**
 * Web push for a signed-in owner's asks and alerts (A1). GET: the public VAPID key and, with `?endpoint=`, which
 * account this browser's subscription is for and its choices (kinds, Hide amounts, time zone, quiet hours). POST:
 * subscribe this browser for an account it is signed in as. PATCH: change this browser's choices. DELETE: stop them.
 */
export async function GET(request: Request): Promise<Response> {
  const publicKey = process.env.VAPID_PUBLIC_KEY ?? null;
  const endpoint = new URL(request.url).searchParams.get("endpoint");
  if (!endpoint) return Response.json({ publicKey, accounts: [] }, { headers: noStore });
  const rows = await db()
    .select({
      net: schema.pushSubscriptions.net,
      account: schema.pushSubscriptions.account,
      kinds: schema.pushSubscriptions.kinds,
      hideAmounts: schema.pushSubscriptions.hideAmounts,
      tz: schema.pushSubscriptions.tz,
      quiet: schema.pushSubscriptions.quiet,
    })
    .from(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.endpoint, endpoint));
  return Response.json({ publicKey, accounts: rows }, { headers: noStore });
}

/** A device's choices: the kinds it takes, its Hide amounts, its time zone, quiet hours. */
const prefsSchema = z.object({
  kinds: z.array(z.enum(PUSH_KINDS)).max(PUSH_KINDS.length).optional(),
  hideAmounts: z.boolean().optional(),
  tz: z.string().min(1).max(64).optional(),
  quiet: z.boolean().optional(),
});
type Prefs = z.infer<typeof prefsSchema>;

/** Only the choices sent; an IANA zone the server can't use falls back to UTC. */
function prefsOf(p: Prefs | undefined) {
  const out: { kinds?: string[]; hideAmounts?: boolean; tz?: string; quiet?: boolean } = {};
  if (!p) return out;
  if (p.kinds) out.kinds = [...new Set(p.kinds)];
  if (p.hideAmounts !== undefined) out.hideAmounts = p.hideAmounts;
  if (p.quiet !== undefined) out.quiet = p.quiet;
  if (p.tz) {
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: p.tz });
      out.tz = p.tz;
    } catch {
      out.tz = "UTC";
    }
  }
  return out;
}

const subscribeSchema = z.object({
  net: z.string(),
  account: z.string().regex(/^\d+\.\d+\.\d+$/),
  subscription: z.object({
    endpoint: z.string().url().max(1000),
    keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
  }),
  prefs: prefsSchema.optional(),
});

export async function POST(request: Request): Promise<Response> {
  const parsed = subscribeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const net = parseNetwork(parsed.data.net);
  const owner = await owns(net, parsed.data.account);
  if (!owner) return Response.json({ error: "sign-in-needed" }, { status: 401, headers: noStore });
  const { endpoint, keys } = parsed.data.subscription;
  const prefs = prefsOf(parsed.data.prefs);
  // One row per browser: its pushes go to the account it last turned them on for.
  await db()
    .insert(schema.pushSubscriptions)
    .values({ net, account: owner.accountId, endpoint, keys, kinds: [...PUSH_DEFAULT_KINDS], ...prefs })
    .onConflictDoUpdate({
      target: schema.pushSubscriptions.endpoint,
      set: { net, account: owner.accountId, keys, lastError: null, ...prefs },
    });
  return Response.json({ ok: true }, { headers: noStore });
}

const changeSchema = z.object({ endpoint: z.string().max(1000), prefs: prefsSchema });

export async function PATCH(request: Request): Promise<Response> {
  const parsed = changeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const [row] = await db()
    .select({ net: schema.pushSubscriptions.net, account: schema.pushSubscriptions.account })
    .from(schema.pushSubscriptions)
    .where(eq(schema.pushSubscriptions.endpoint, parsed.data.endpoint));
  if (!row) return Response.json({ error: "not-found" }, { status: 404, headers: noStore });
  if (!(await owns(row.net, row.account)))
    return Response.json({ error: "sign-in-needed" }, { status: 401, headers: noStore });
  const prefs = prefsOf(parsed.data.prefs);
  if (Object.keys(prefs).length > 0)
    await db()
      .update(schema.pushSubscriptions)
      .set(prefs)
      .where(eq(schema.pushSubscriptions.endpoint, parsed.data.endpoint));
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
