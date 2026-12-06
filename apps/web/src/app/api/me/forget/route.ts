import { condition } from "@kakehiki/core";
import { z } from "zod";
import { forget, liveAgents } from "@/server/my-data";
import { owns, signOut } from "@/server/session";
import { parseNetwork } from "@/settings/device";

const noStore = { "Cache-Control": "no-store" };
const schema = z.object({
  net: z.string(),
  account: z.string().regex(/^\d+\.\d+\.\d+$/),
  /** The account ID typed by hand: the confirmation. */
  confirm: z.string(),
});

/**
 * Settings → Data → Forget me (flows/money.md §7): refused while an agent still runs (delete it first); otherwise the
 * account's off-chain data is deleted, the sign-in is dropped, and the receipt says what stays on Hedera.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const net = parseNetwork(parsed.data.net);
  const owner = await owns(net, parsed.data.account);
  if (!owner) return Response.json({ error: "sign-in-needed" }, { status: 401, headers: noStore });
  if (parsed.data.confirm.trim() !== owner.accountId)
    return Response.json({ error: "confirm-mismatch" }, { status: 400, headers: noStore });
  const live = await liveAgents(net, owner.accountId);
  if (live.length > 0) {
    const c = condition("forget-agents-live", net, {
      names: live.slice(0, 3).join(", ") + (live.length > 3 ? ` and ${live.length - 3} more` : ""),
      verb: live.length === 1 ? "runs" : "run",
    });
    return Response.json(
      { ok: false, condition: c.id, copy: c.copy, fix: c.fix, fixCopy: c.fixCopy },
      { status: 409, headers: noStore },
    );
  }
  const receipt = await forget(net, owner.accountId);
  await signOut(net, owner.accountId);
  return Response.json({ ok: true, ...receipt }, { headers: noStore });
}
