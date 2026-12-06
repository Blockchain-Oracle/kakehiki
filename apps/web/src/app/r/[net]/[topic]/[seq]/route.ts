import { NETWORK_CONFIG, type Network } from "@kakehiki/core";

/**
 * One HCS record on HashScan. HashScan has no page per topic message, but it opens a message's transaction by its
 * consensus timestamp, with the message itself on its Message tab. Only the mirror node knows that timestamp, so
 * this looks it up once and redirects; a record never moves, so browsers keep the answer. Anything unknown goes to
 * the topic's own page instead of an error.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ net: string; topic: string; seq: string }> },
) {
  const { net, topic, seq } = await params;
  if (!(net in NETWORK_CONFIG) || !/^0\.0\.\d+$/.test(topic) || !/^\d+$/.test(seq)) {
    return new Response("Not a record", { status: 404 });
  }
  const config = NETWORK_CONFIG[net as Network];
  const topicPage = `${config.hashscanUrl}/topic/${topic}`;
  try {
    const res = await fetch(`${config.mirrorUrl}/api/v1/topics/${topic}/messages/${seq}`, {
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 31_536_000 },
    });
    const ts = res.ok
      ? ((await res.json()) as { consensus_timestamp?: string }).consensus_timestamp
      : undefined;
    if (!ts || !/^\d+\.\d+$/.test(ts)) return Response.redirect(topicPage, 302);
    return new Response(null, {
      status: 308,
      headers: {
        Location: `${config.hashscanUrl}/transaction/${ts}`,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return Response.redirect(topicPage, 302);
  }
}
