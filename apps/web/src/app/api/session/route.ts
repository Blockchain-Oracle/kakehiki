import { NETWORKS } from "@kakehiki/core";
import { z } from "zod";
import { owners, signIn, signOut, verifyProof } from "@/server/session";

/** The accounts this browser has proven it owns (none is a normal state: owner-only actions ask to sign in). */
export async function GET(): Promise<Response> {
  return Response.json({ owners: await owners() }, { headers: { "cache-control": "no-store" } });
}

/** A signed challenge: checked against the account's key on the mirror node, then remembered in an HttpOnly cookie. */
export async function POST(request: Request): Promise<Response> {
  const result = await verifyProof(await request.json().catch(() => null));
  if ("error" in result) return Response.json({ error: result.error }, { status: 401 });
  await signIn(result.owner);
  return Response.json({ owner: result.owner });
}

const signOutSchema = z.object({ net: z.enum(NETWORKS), accountId: z.string().regex(/^0\.0\.\d+$/) });

export async function DELETE(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const parsed = signOutSchema.safeParse({
    net: url.searchParams.get("net"),
    accountId: url.searchParams.get("accountId"),
  });
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  await signOut(parsed.data.net, parsed.data.accountId);
  return Response.json({ owners: await owners() });
}
