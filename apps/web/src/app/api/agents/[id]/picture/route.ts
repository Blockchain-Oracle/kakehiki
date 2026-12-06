import { agentFaceSvg } from "@kakehiki/core/faces";
import { agentRow } from "@/server/agents";

/** The agent's picture: the 256 px upload it published to HCS-1, or its drawn face (the same bytes as on Hedera). */
export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/agents/[id]/picture">,
): Promise<Response> {
  const { id } = await ctx.params;
  const row = await agentRow(id);
  if (!row) return new Response(null, { status: 404 });
  const picture = (
    row.settings as { picture?: { kind: string; roll?: number; mime?: string; base64?: string } }
  ).picture;
  const headers = { "Cache-Control": "public, max-age=86400" };
  if (picture?.kind === "upload" && picture.base64 && picture.mime)
    return new Response(Buffer.from(picture.base64, "base64"), {
      headers: { ...headers, "Content-Type": picture.mime },
    });
  return new Response(agentFaceSvg(row.name, { roll: picture?.roll ?? 0 }), {
    headers: { ...headers, "Content-Type": "image/svg+xml" },
  });
}
