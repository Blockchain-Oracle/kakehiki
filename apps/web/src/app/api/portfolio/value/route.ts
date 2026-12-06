import type { EntityId } from "@kakehiki/core";
import { valueHistory } from "@/server/value-history";
import { parseNetwork } from "@/settings/device";
import { VALUE_RANGES, type ValueRange } from "@/wallet/value";

const ACCOUNT = /^0\.0\.\d{1,12}$/;

/**
 * An account's value over a range: `?net=&account=0.0.x&range=1D|1W|All` gives its value in dollars at each moment,
 * oldest first, read from the mirror node (public data; nothing is written). The page draws "now" from its own read.
 */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const net = parseNetwork(params.get("net"));
  const account = params.get("account") ?? "";
  const range = params.get("range") as ValueRange;
  if (!ACCOUNT.test(account) || !VALUE_RANGES.includes(range)) {
    return Response.json({ error: "bad-request" }, { status: 400 });
  }
  try {
    const { points, bornMs } = await valueHistory(net, account as EntityId, range);
    return Response.json(
      { range, points, bornMs, readAtMs: Date.now() },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  } catch (error) {
    console.error("value history", error);
    return Response.json({ error: "mirror" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
