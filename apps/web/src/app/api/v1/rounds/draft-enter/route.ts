import { condition, NETWORK_NAMES } from "@kakehiki/core";
import { z } from "zod";
import { keyOf, keyUsed } from "@/server/api-keys";
import { badRequest, DRAFTS_PER_MIN, draftEnter, limit, preflight, refuse } from "@/server/api-v1";
import { assetParam, cadenceParam, netParam, sideParam } from "../../_shared";

const schema = z.object({
  network: netParam,
  asset: assetParam,
  cadence: cadenceParam,
  side: sideParam,
  usd: z.number().positive().max(1_000_000),
  /** The account the call is for; the key's own account when left out. Only that account's key can sign it. */
  account: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
});

/**
 * rounds.draft_enter (A3): an API key's call on the next round, as an unsigned transaction for the account, or the
 * steps it needs first. Kakehiki signs nothing here.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest(parsed.error.issues);
  const { network, asset, cadence, side, usd } = parsed.data;
  const key = await keyOf(request);
  if (!key) return refuse(condition("api-key-needed", network));
  if (key.net !== network)
    return refuse(condition("api-key-other-network", network, { keyNetwork: NETWORK_NAMES[key.net] }));
  const limited = limit(`key:${key.id}`, DRAFTS_PER_MIN, network);
  if (limited) return limited;
  await keyUsed(key.id);
  return draftEnter({ net: network, asset, cadence, side, usd, account: parsed.data.account ?? key.account });
}

export const OPTIONS = preflight;
