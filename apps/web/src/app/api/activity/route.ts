import { ACTION_ACTORS, type EntityId, MONEY_ACTION_NAMES, MONEY_ACTIONS, NETWORKS } from "@kakehiki/core";
import { pendingActivityCount, startActivity } from "@kakehiki/db";
import { z } from "zod";
import type { ActivityAnswer, ActivityList } from "@/flow/activity-api";
import { accountActivity, activityView, agentForFilter } from "@/server/activity";
import { db } from "@/server/db";
import { browserOf } from "@/server/requester";

const entityId = z.string().regex(/^0\.0\.\d+$/);
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const units = z.string().regex(/^\d{1,30}$/);

const startSchema = z
  .object({
    clientRef: z.uuid(),
    net: z.enum(NETWORKS),
    account: entityId,
    actor: z.enum(ACTION_ACTORS),
    action: z.enum(MONEY_ACTION_NAMES),
    token: z.enum(["HBAR", "USDC", "WHBAR"]).optional(),
    amount: units.optional(),
    to: z.string().max(64).optional(),
    txId: z
      .string()
      .regex(/^0\.0\.\d+@\d+\.\d+$/)
      .optional(),
    evm: z
      .object({
        from: address,
        to: address,
        data: z
          .string()
          .regex(/^0x[0-9a-fA-F]*$/)
          .max(20_000),
        value: units,
        nonce: z.number().int().nonnegative(),
      })
      .optional(),
  })
  // A native transaction is paid by the account it is written for: its ID starts with that account.
  .refine((body) => !body.txId || body.txId.startsWith(`${body.account}@`), { path: ["txId"] })
  .refine((body) => Boolean(body.txId) !== Boolean(body.evm), { path: ["evm"] });

/** Writes an action down before the wallet is asked; another one still open on the same object answers 409. */
export async function POST(request: Request): Promise<Response> {
  const browser = browserOf(request);
  const parsed = startSchema.safeParse(await request.json().catch(() => null));
  if (!browser || !parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const body = parsed.data;
  const { row, conflict } = await startActivity(db(), {
    net: body.net,
    clientRef: body.clientRef,
    account: body.account,
    actor: body.actor,
    surface: "web",
    action: body.action,
    objectRef: MONEY_ACTIONS[body.action],
    browser,
    state: "sending",
    txId: body.txId ?? null,
    token: body.token ?? null,
    amount: body.amount ? BigInt(body.amount) : null,
    detail: { ...(body.to ? { to: body.to } : {}), ...(body.evm ? { evm: body.evm } : {}) },
  });
  const answer: ActivityAnswer = conflict
    ? { activity: activityView(row), condition: "checking-last" }
    : { activity: activityView(row) };
  return Response.json(answer, { status: conflict ? 409 : 201 });
}

/**
 * An account's actions, newest first, a page at a time (`before` is the last row's time), optionally only some kinds:
 * the worker's for anyone, this browser's own for it. `pending` counts the ones still open.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = z.enum(NETWORKS).safeParse(params.get("net"));
  const account = entityId.safeParse(params.get("account"));
  const limit = z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .catch(10)
    .parse(params.get("limit") ?? undefined);
  const before = z.iso
    .datetime()
    .optional()
    .catch(undefined)
    .parse(params.get("before") ?? undefined);
  const actions = z
    .array(z.string().regex(/^[a-z][a-z_-]{1,31}$/))
    .max(16)
    .catch([])
    .parse(params.get("actions")?.split(",").filter(Boolean) ?? []);
  const agentId = z
    .uuid()
    .optional()
    .catch(undefined)
    .parse(params.get("agent") ?? undefined);
  if (!net.success || !account.success) return Response.json({ error: "bad request" }, { status: 400 });
  const agent = agentId ? await agentForFilter(net.data, agentId) : undefined;
  if (agentId && !agent) {
    const empty: ActivityList = { activity: [], pending: 0, next: null };
    return Response.json(empty);
  }
  const browser = browserOf(request);
  const [page, pending] = await Promise.all([
    accountActivity(net.data, account.data as EntityId, browser, {
      limit,
      before: before ? new Date(before) : undefined,
      actions,
      agent: agent ?? undefined,
    }),
    pendingActivityCount(db(), net.data, account.data, browser),
  ]);
  const list: ActivityList = { activity: page.views, pending, next: page.next };
  return Response.json(list);
}
