import { z } from "zod";
import { createApiKey, listApiKeys } from "@/server/api-keys";
import { owns } from "@/server/session";
import { parseNetwork } from "@/settings/device";

const noStore = { "Cache-Control": "no-store" };
const MAX_LIVE_KEYS = 10;

/** Settings → Developers (A3): a signed-in owner's API keys on one network. GET lists them; POST makes one, shown once. */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const net = parseNetwork(url.searchParams.get("net"));
  const owner = await owns(net, url.searchParams.get("account"));
  if (!owner) return Response.json({ error: "sign-in-needed" }, { status: 401, headers: noStore });
  return Response.json({ keys: await listApiKeys(net, owner.accountId) }, { headers: noStore });
}

const createSchema = z.object({
  net: z.string(),
  account: z.string().regex(/^\d+\.\d+\.\d+$/),
  name: z.string().trim().min(1).max(60),
});

export async function POST(request: Request): Promise<Response> {
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const net = parseNetwork(parsed.data.net);
  const owner = await owns(net, parsed.data.account);
  if (!owner) return Response.json({ error: "sign-in-needed" }, { status: 401, headers: noStore });
  const live = (await listApiKeys(net, owner.accountId)).filter((k) => !k.revokedAt);
  if (live.length >= MAX_LIVE_KEYS)
    return Response.json({ error: "too-many-keys", max: MAX_LIVE_KEYS }, { status: 429, headers: noStore });
  const made = await createApiKey(net, owner.accountId, parsed.data.name);
  return Response.json(made, { status: 201, headers: noStore });
}
