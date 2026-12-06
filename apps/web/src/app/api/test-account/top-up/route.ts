import { type EntityId, TEST_ACCOUNT } from "@kakehiki/core";
import {
  lastTopUp,
  nextTopUpAt,
  requestTopUp,
  testAccountByAccountId,
  topUpById,
  topUpsFromIp,
} from "@kakehiki/db";
import { accountInfo } from "@kakehiki/hedera";
import { z } from "zod";
import { db } from "@/server/db";
import { ipHash } from "@/server/requester";
import { funderOpen, TEST_NET } from "@/server/test-accounts";
import type { TopUpAnswer, TopUpView } from "@/wallet/test-account-api";

const accountId = z.string().regex(/^0\.0\.\d+$/);
const DAY_MS = 86_400_000;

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

/**
 * "Get test funds" on Testnet: once a day per account, while the funder has stock. A test account Kakehiki made gets
 * it as such; any other Testnet account (a wallet someone brought) also has a cap per address, a few a day.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = z.object({ accountId }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const database = db();
  const own = await testAccountByAccountId(database, TEST_NET, parsed.data.accountId);
  let from: string | null = null;
  if (own?.state !== "funded") {
    if (!(await accountInfo(TEST_NET, parsed.data.accountId as EntityId))) {
      return Response.json({ error: "no such account on Testnet" }, { status: 404 });
    }
    from = ipHash(request);
    const asked = await topUpsFromIp(database, TEST_NET, from);
    const first = asked[0];
    if (asked.length >= TEST_ACCOUNT.topUp.perIpPerDay && first) {
      const nextAt = new Date(first.getTime() + DAY_MS).toISOString();
      return Response.json(
        { topUp: null, nextAt, open: await funderOpen(), condition: "test-funds-wait" } satisfies TopUpAnswer,
        { status: 429 },
      );
    }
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
  const row = await requestTopUp(database, TEST_NET, parsed.data.accountId, from);
  return Response.json({ topUp: topUpView(row), nextAt: null, open } satisfies TopUpAnswer);
}
