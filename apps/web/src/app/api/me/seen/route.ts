import { z } from "zod";
import { recordVisit } from "@/server/my-data";
import { owns } from "@/server/session";
import { parseNetwork } from "@/settings/device";

const noStore = { "Cache-Control": "no-store" };
const schema = z.object({
  net: z.string(),
  account: z.string().regex(/^\d+\.\d+\.\d+$/),
  kind: z.enum(["test", "native", "evm"]),
});

/**
 * The page says its owner is here (once a minute while it is visible): the worker sends no result push to someone on
 * the site, and the first visit after 8 h or more gets "While you were away", once.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const net = parseNetwork(parsed.data.net);
  const owner = await owns(net, parsed.data.account);
  if (!owner) return Response.json({ error: "sign-in-needed" }, { status: 401, headers: noStore });
  const away = await recordVisit(net, owner, parsed.data.kind);
  return Response.json({ away }, { headers: noStore });
}
