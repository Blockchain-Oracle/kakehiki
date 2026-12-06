import { NETWORK_CONFIG } from "@kakehiki/core";
import { z } from "zod";
import { agentRow, readDecisions, toView } from "@/server/agents";
import { APP_URL, badRequest, json, preflight, readLimit } from "@/server/api-v1";
import { hashscanRecord } from "@/wallet/sign";
import { query } from "../../../_shared";
import { publicAgent } from "../../_public";

const schema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  before: z.coerce.number().int().positive().optional(),
});

/** agents.decisions: an agent's decisions, newest first, as its HCS records say them (public data only). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const parsed = schema.safeParse(query(request));
  if (!parsed.success || !/^[0-9a-f-]{36}$/.test(id)) return badRequest(parsed.error?.issues ?? "bad id");
  const row = await agentRow(id);
  if (!row || row.state === "draft") return json({ ok: false, error: "not-found" }, 404);
  const agent = toView(row);
  const limited = readLimit(request, agent.net);
  if (limited) return limited;
  const list = await readDecisions(id, { limit: parsed.data.limit, before: parsed.data.before });
  const hashscan = NETWORK_CONFIG[agent.net].hashscanUrl;
  return json({
    ok: true,
    agent: publicAgent(agent),
    decisions: list.map((d) => ({
      n: d.n,
      outcome: d.outcome,
      action: d.action,
      why: d.why,
      market: d.market,
      size: d.size,
      price: d.px,
      chance: d.chance,
      checks: d.checks,
      feeds: d.feeds,
      model: d.model,
      execution: d.executionState,
      tx: d.executionTxId ? `${hashscan}/transaction/${d.executionTxId}` : null,
      record:
        agent.decisionTopicId && d.decisionSeq
          ? `${APP_URL}${hashscanRecord(agent.net, agent.decisionTopicId, d.decisionSeq)}`
          : null,
      recordHash: d.recordHash,
      prevHash: d.prevHash,
      page: `${APP_URL}/agents/${id}/decisions/${d.n}`,
    })),
    next: list.length === parsed.data.limit ? list.at(-1)?.n : null,
  });
}

export const OPTIONS = preflight;
