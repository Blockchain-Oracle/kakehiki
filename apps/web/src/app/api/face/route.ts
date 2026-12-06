import { agentFaceSvg } from "@kakehiki/core/faces";

const SEED = /^[\p{L}\p{N}_ .#:'-]{1,80}$/u;

/**
 * An agent's face as SVG (D56): `?seed=` is its name (or, until an agent has one, its address), so the same agent
 * looks the same on the round chart, the leaderboard and its page. Drawn from the seed alone: cached for good.
 */
export function GET(request: Request): Response {
  const seed = new URL(request.url).searchParams.get("seed") ?? "";
  if (!SEED.test(seed)) return Response.json({ error: "bad-request" }, { status: 400 });
  return new Response(agentFaceSvg(seed), {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
