/**
 * The Activity routes (`/api/activity`), shared by the routes and the page: an action is written down before the
 * wallet is asked, told what the wallet answered, and settled by the server's reading of the mirror node. Amounts
 * travel as strings (base units); this browser's ID travels in a header.
 */
import type { ActionActor, MoneyAction, Network } from "@kakehiki/core";
import type { EvmCall } from "@kakehiki/hedera/outcome";
import { BROWSER_HEADER, browserId } from "@/wallet/browser-id";

export type ActivityStateView =
  | "sending"
  | "accepted"
  | "done"
  | "failed"
  | "unknown"
  | "expired"
  | "rejected"
  | "waiting"
  | "partial"
  | "requested"
  | "cancelled";

export interface ActivityView {
  clientRef: string;
  action: string;
  /** Who did it: you, the test account, an agent, the House, the keeper. */
  actor: "person" | "test_account" | "agent" | "house" | "keeper";
  /** Where it came from: this site, voice, a push, the API, MCP, the worker, or the chain (made elsewhere, or paid). */
  surface: "web" | "voice" | "push" | "api" | "mcp" | "worker" | "chain";
  state: ActivityStateView;
  txId: string | null;
  token: string | null;
  amount: string | null;
  failure: string | null;
  /** What the action was about, as the page wrote it (a recipient, a limit). */
  to: string | null;
  /** A row read from the chain: its round, for the page to name in the reader's own zone. */
  round: ActivityRound | null;
  /** The agent that did it (or whose call was paid), for the By column's face and the agent filter. */
  agent?: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityRound {
  asset: string;
  cadence: string;
  startMs: number;
  endMs: number;
  side: "up" | "down";
}

export interface StartRequest {
  clientRef: string;
  net: Network;
  account: string;
  actor: ActionActor;
  action: MoneyAction;
  token?: string;
  amount?: string;
  to?: string;
  /** A native transaction's ID, fixed before the wallet is asked. */
  txId?: string;
  /** An EVM call as it is put to the wallet. */
  evm?: EvmCall;
}

export interface PatchRequest {
  /** The EVM hash the wallet answered with. */
  txId?: string;
  /** When the wallet answered (Unix seconds). */
  sentAt?: number;
  /** `accepted`: the wallet sent it; `rejected`: declined in the wallet; `refused`: the network's precheck said no. */
  state?: "accepted" | "rejected" | "refused";
  /** For `refused`: the precheck status. */
  failure?: string;
  /** Read the mirror node now and settle the row if it can be. */
  check?: boolean;
}

export interface ActivityAnswer {
  activity: ActivityView;
  /** `checking-last`: another action on the same object is still open (it comes back as `activity`). */
  condition?: "checking-last";
}

/** A page of an account's Activity, how many are still open, and where the next page starts. */
export interface ActivityList {
  activity: ActivityView[];
  pending: number;
  next: string | null;
}

export const OPEN_VIEW_STATES: readonly ActivityStateView[] = ["sending", "accepted", "unknown"];

async function call<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T | null }> {
  const response = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", [BROWSER_HEADER]: browserId() },
  });
  return { status: response.status, body: (await response.json().catch(() => null)) as T | null };
}

export async function startActivity(request: StartRequest): Promise<ActivityAnswer> {
  const { status, body } = await call<ActivityAnswer>("/api/activity", {
    method: "POST",
    body: JSON.stringify(request),
  });
  if (!body?.activity) throw new Error(`Kakehiki's server answered ${status}`);
  return body;
}

export async function patchActivity(clientRef: string, patch: PatchRequest): Promise<ActivityView | null> {
  const { body } = await call<ActivityAnswer>(`/api/activity/${clientRef}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return body?.activity ?? null;
}

export async function listActivity(
  network: Network,
  account: string,
  options: {
    limit?: number;
    before?: string | null;
    actions?: readonly string[];
    agent?: string | null;
  } = {},
): Promise<ActivityList> {
  const query = new URLSearchParams({ net: network, account, limit: String(options.limit ?? 10) });
  if (options.before) query.set("before", options.before);
  if (options.agent) query.set("agent", options.agent);
  if (options.actions?.length) query.set("actions", options.actions.join(","));
  const { status, body } = await call<ActivityList>(`/api/activity?${query}`);
  if (!body?.activity) throw new Error(`Kakehiki's server answered ${status}`);
  return body;
}
