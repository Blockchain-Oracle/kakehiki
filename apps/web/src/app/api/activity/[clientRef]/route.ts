import { activityByClientRef, OPEN_STATES, updateOpenActivity } from "@kakehiki/db";
import { z } from "zod";
import type { ActivityAnswer } from "@/flow/activity-api";
import { activityView, settleRow } from "@/server/activity";
import { db } from "@/server/db";
import { browserOf } from "@/server/requester";

const patchSchema = z.object({
  txId: z
    .string()
    .regex(/^0x[0-9a-fA-F]{64}$/)
    .optional(),
  sentAt: z.number().positive().optional(),
  state: z.enum(["accepted", "rejected", "refused"]).optional(),
  /** For `refused`: the network's precheck status (nothing reached consensus). */
  failure: z
    .string()
    .regex(/^[A-Z_]{3,64}$/)
    .optional(),
  check: z.boolean().optional(),
});

/**
 * What the wallet answered for an action this browser wrote down: its hash (EVM) and that it was sent, that the person
 * declined, or that the network refused it before consensus; `check` reads the mirror node and settles the row when
 * it can. A settled row doesn't change.
 */
export async function PATCH(
  request: Request,
  ctx: RouteContext<"/api/activity/[clientRef]">,
): Promise<Response> {
  const { clientRef } = await ctx.params;
  const browser = browserOf(request);
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!browser || !parsed.success || !z.uuid().safeParse(clientRef).success) {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  let row = await activityByClientRef(db(), clientRef);
  // Only the browser that wrote the row may tell it anything (its ID is the row's key).
  if (!row || row.browser !== browser) return Response.json({ error: "not found" }, { status: 404 });
  const patch = parsed.data;
  const open = (OPEN_STATES as readonly string[]).includes(row.state);

  if (open && (patch.txId || patch.state === "accepted")) {
    row =
      (await updateOpenActivity(db(), clientRef, {
        state: "accepted",
        txId: row.txId ?? patch.txId ?? null,
        detail: { ...row.detail, sentAt: patch.sentAt ?? Date.now() / 1000 },
      })) ?? row;
  }
  // Declined in the wallet, or refused by the network before consensus: only while nothing was accepted. The row is
  // this browser's own, so what it says here holds only its own lock.
  if (patch.state === "rejected" && row.state === "sending") {
    row = (await updateOpenActivity(db(), clientRef, { state: "rejected", failure: "DECLINED" })) ?? row;
  }
  if (patch.state === "refused" && row.state === "sending") {
    row =
      (await updateOpenActivity(db(), clientRef, {
        state: "failed",
        failure: patch.failure ?? "REFUSED",
        detail: { ...row.detail, executed: false },
      })) ?? row;
  }
  if (patch.check && (OPEN_STATES as readonly string[]).includes(row.state)) row = await settleRow(row);
  return Response.json({ activity: activityView(row) } satisfies ActivityAnswer);
}
