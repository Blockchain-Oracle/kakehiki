import { type DecisionView, readDecisions } from "@/server/agents";

const OUTCOMES = ["act", "hold", "blocked", "asked"] as const;

/** An agent's decisions, newest first: `?before=<n>` for the next page, `?outcome=` to filter. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/agents/[id]/decisions">,
): Promise<Response> {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ error: "not-found" }, { status: 404 });
  const params = new URL(request.url).searchParams;
  const before = Number(params.get("before"));
  const outcome = (OUTCOMES as readonly string[]).includes(params.get("outcome") ?? "")
    ? (params.get("outcome") as DecisionView["outcome"])
    : undefined;
  try {
    const rows = await readDecisions(id, {
      before: Number.isSafeInteger(before) && before > 0 ? before : undefined,
      outcome,
      limit: 40,
    });
    return Response.json({ rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("agent decisions", error);
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
