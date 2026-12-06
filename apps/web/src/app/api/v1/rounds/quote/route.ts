import { z } from "zod";
import { badRequest, json, preflight, readLimit, refuse, roundsQuote } from "@/server/api-v1";
import { assetParam, cadenceParam, netParam, query, sideParam } from "../../_shared";

const schema = z.object({ network: netParam, asset: assetParam, cadence: cadenceParam, side: sideParam });

/** rounds.quote: the next round's price for a side from RoundBook's own quote, what it pays, what the House can take. */
export async function GET(request: Request): Promise<Response> {
  const parsed = schema.safeParse(query(request));
  if (!parsed.success) return badRequest(parsed.error.issues);
  const { network, asset, cadence, side } = parsed.data;
  const limited = readLimit(request, network);
  if (limited) return limited;
  const answer = await roundsQuote(network, asset, cadence, side === "up");
  if (!answer) return badRequest("unknown series");
  return "refusal" in answer && answer.refusal ? refuse(answer.refusal) : json(answer.quote);
}

export const OPTIONS = preflight;
