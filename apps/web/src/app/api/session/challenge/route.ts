import { NETWORKS } from "@kakehiki/core";
import { z } from "zod";
import { challenge } from "@/server/session";

const schema = z.object({ net: z.enum(NETWORKS), accountId: z.string().regex(/^0\.0\.\d+$/) });

/** The message an owner signs to sign in, with the server's ticket for it (valid five minutes). */
export async function POST(request: Request): Promise<Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  return Response.json(challenge(parsed.data.net, parsed.data.accountId as `0.0.${number}`), {
    headers: { "cache-control": "no-store" },
  });
}
