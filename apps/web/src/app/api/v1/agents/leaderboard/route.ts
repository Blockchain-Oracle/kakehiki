import { AGENT_KINDS } from "@kakehiki/core";
import { z } from "zod";
import { BOARD_WINDOWS, readBoard } from "@/server/agents";
import { badRequest, json, preflight, readLimit } from "@/server/api-v1";
import { netParam, query } from "../../_shared";
import { publicAgent } from "../_public";

const schema = z.object({
  network: netParam,
  kind: z.enum(AGENT_KINDS).default("news_trader"),
  window: z.enum(BOARD_WINDOWS).default("7d"),
});

/** agents.leaderboard: the board the Agents page draws, rank and measures per agent, with links to its HCS records. */
export async function GET(request: Request): Promise<Response> {
  const parsed = schema.safeParse(query(request));
  if (!parsed.success) return badRequest(parsed.error.issues);
  const { network, kind, window } = parsed.data;
  const limited = readLimit(request, network);
  if (limited) return limited;
  const rows = await readBoard(network, kind, window);
  return json({
    ok: true,
    network,
    kind,
    window,
    rows: rows.map((r) => ({
      rank: r.rank,
      agent: publicAgent(r.agent),
      measures: {
        returnPct: r.stats.returnPct,
        pnlUsd: r.stats.pnlUsd,
        brier: r.stats.brier,
        winRate: r.stats.winRate,
        maxDrawdownUsd: r.stats.maxDrawdownUsd,
        decisions: r.stats.decisions,
        calls: r.stats.calls,
        thinkingUsd: r.stats.thinkingUsd,
        measure: r.stats.measure,
        lastActiveMs: r.stats.lastActiveMs,
      },
    })),
  });
}

export const OPTIONS = preflight;
