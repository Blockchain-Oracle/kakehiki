import { badRequest, json, preflight, readLimit, roundsList } from "@/server/api-v1";
import { netParam, query } from "../_shared";

/** rounds.list: every series on a network, its live round, the next round's prices and anything stopping calls. */
export async function GET(request: Request): Promise<Response> {
  const net = netParam.safeParse(query(request).network);
  if (!net.success) return badRequest(net.error.issues);
  const limited = readLimit(request, net.data);
  if (limited) return limited;
  return json(await roundsList(net.data));
}

export const OPTIONS = preflight;
