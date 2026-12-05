import { lastTopUp, nextTopUpAt, requestTopUp, testAccountByAccountId, topUpById } from "@kakehiki/db";
import { z } from "zod";
import { db } from "@/server/db";
import { funderOpen, TEST_NET } from "@/server/test-accounts";
import type { TopUpAnswer, TopUpView } from "@/wallet/test-account-api";

const accountId = z.string().regex(/^0\.0\.\d+$/);

function topUpView(row: { id: string; state: TopUpView["state"]; txId: string | null }): TopUpView {
  return { id: row.id, state: row.state, txId: row.txId };
}

/** A top-up by id (`?id=`), or when this test account can next get test funds (`?accountId=`). */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const open = await funderOpen();
  const id = z.uuid().safeParse(params.get("id"));
  if (id.success) {
    const row = await topUpById(db(), id.data);
    return Response.json({ topUp: row ? topUpView(row) : null, nextAt: null, open } satisfies TopUpAnswer);
  }
  const account = accountId.safeParse(params.get("accountId"));
  if (!account.success) return Response.json({ error: "bad request" }, { status: 400 });
  const next = nextTopUpAt(await lastTopUp(db(), TEST_NET, account.data));
  return Response.json({ topUp: null, nextAt: next?.toISOString() ?? null, open } satisfies TopUpAnswer);
}

/** "Get test funds": once a day, for test accounts Kakehiki made, while the funder has stock. */
export async function POST(request: Request): Promise<Response> {
  const parsed = z.object({ accountId }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const database = db();
  const account = await testAccountByAccountId(database, TEST_NET, parsed.data.accountId);
  if (account?.state !== "funded") {
    return Response.json({ error: "not a funded test account" }, { status: 404 });
  }
  const next = nextTopUpAt(await lastTopUp(database, TEST_NET, parsed.data.accountId));
  const open = await funderOpen();
  if (next) {
    return Response.json(
      { topUp: null, nextAt: next.toISOString(), open, condition: "test-funds-wait" } satisfies TopUpAnswer,
      { status: 429 },
    );
  }
  if (!open) {
    return Response.json({
      topUp: null,
      nextAt: null,
      open,
      condition: "test-funds-out",
    } satisfies TopUpAnswer);
  }
  const row = await requestTopUp(database, TEST_NET, parsed.data.accountId);
  return Response.json({ topUp: topUpView(row), nextAt: null, open } satisfies TopUpAnswer);
}
