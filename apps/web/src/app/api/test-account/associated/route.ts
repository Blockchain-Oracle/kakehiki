import { markTestAccountAssociated } from "@kakehiki/db";
import { z } from "zod";
import { db } from "@/server/db";
import { TEST_NET, view } from "@/server/test-accounts";
import type { TestAccountAnswer } from "@/wallet/test-account-api";

const body = z.object({
  publicKey: z.string().regex(/^0[23][0-9a-f]{64}$/i),
  txId: z
    .string()
    .regex(/^\d+\.\d+\.\d+@\d+\.\d+$/)
    .nullish(),
});

/**
 * The browser's key associated USDC (which also completed its account): the funder sends the USDC grant next. It
 * checks the association on the mirror node itself, so a false claim here only wakes it early.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const row = await markTestAccountAssociated(
    db(),
    TEST_NET,
    parsed.data.publicKey.toLowerCase(),
    parsed.data.txId ?? null,
  );
  if (!row) return Response.json({ error: "no such test account" }, { status: 404 });
  return Response.json({ account: view(row), open: true } satisfies TestAccountAnswer);
}
