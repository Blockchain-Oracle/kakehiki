import { revokeApiKey } from "@/server/api-keys";
import { owns } from "@/server/session";
import { parseNetwork } from "@/settings/device";

const noStore = { "Cache-Control": "no-store" };

/** Revokes one of a signed-in owner's API keys: drafts with it are refused from the next call. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const url = new URL(request.url);
  const net = parseNetwork(url.searchParams.get("net"));
  const owner = await owns(net, url.searchParams.get("account"));
  if (!owner) return Response.json({ error: "sign-in-needed" }, { status: 401, headers: noStore });
  if (!/^[0-9a-f-]{36}$/.test(id))
    return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const done = await revokeApiKey(net, owner.accountId, id);
  return Response.json({ ok: done }, { status: done ? 200 : 404, headers: noStore });
}
