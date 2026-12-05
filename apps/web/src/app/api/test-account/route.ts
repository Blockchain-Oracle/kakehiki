import { PublicKey } from "@hiero-ledger/sdk";
import { TEST_ACCOUNT } from "@kakehiki/core";
import { requestTestAccount, testAccountByBrowser, testAccountByKey, testAccountsFromIp } from "@kakehiki/db";
import { z } from "zod";
import { db } from "@/server/db";
import { ipHash, validJudgeCode } from "@/server/requester";
import { funderOpen, TEST_NET, view } from "@/server/test-accounts";
import type { TestAccountAnswer } from "@/wallet/test-account-api";

/** A compressed secp256k1 public key, hex, as the browser's key exports it. */
const publicKey = z.string().regex(/^0[23][0-9a-f]{64}$/i);

/** Where a browser's test account stands, and whether a new one can be funded now. */
export async function GET(request: Request): Promise<Response> {
  const key = publicKey.safeParse(new URL(request.url).searchParams.get("publicKey"));
  const open = await funderOpen();
  if (!key.success) return Response.json({ account: null, open } satisfies TestAccountAnswer);
  const row = await testAccountByKey(db(), TEST_NET, key.data.toLowerCase());
  return Response.json({ account: row ? view(row) : null, open } satisfies TestAccountAnswer);
}

const body = z.object({
  publicKey,
  browserId: z.string().min(8).max(64),
  judge: z.string().max(64).nullish(),
});

/**
 * Asks the funder for a test account on this browser's key: the same key always resumes the same account; another
 * key from this browser is refused (one per browser); more than a few a day from one network need a judge code.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad request" }, { status: 400 });
  const key = parsed.data.publicKey.toLowerCase();
  const database = db();

  const existing = await testAccountByKey(database, TEST_NET, key);
  if (existing) return Response.json({ account: view(existing), open: true } satisfies TestAccountAnswer);

  const open = await funderOpen();
  const answer = (condition: TestAccountAnswer["condition"], status: number) =>
    Response.json({ account: null, open, condition } satisfies TestAccountAnswer, { status });

  const mine = await testAccountByBrowser(database, TEST_NET, parsed.data.browserId);
  if (mine) return answer("test-account-limit", 409);
  if (!open) return answer("test-funds-out", 200);

  const judgeCode = validJudgeCode(parsed.data.judge);
  const ip = ipHash(request);
  if (!judgeCode && (await testAccountsFromIp(database, ip)) >= TEST_ACCOUNT.perIpPerDay) {
    return answer("test-account-ip-limit", 429);
  }

  const evmAddress = `0x${PublicKey.fromStringECDSA(key).toEvmAddress()}`;
  const row = await requestTestAccount(database, {
    net: TEST_NET,
    publicKey: key,
    evmAddress,
    browserId: parsed.data.browserId,
    ipHash: ip,
    judgeCode,
  });
  return Response.json({ account: view(row), open } satisfies TestAccountAnswer);
}
