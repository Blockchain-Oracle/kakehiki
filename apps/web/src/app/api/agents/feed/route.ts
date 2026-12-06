import { FeedRefused, readOwnerFeed } from "@kakehiki/agents/news";
import { ipHash } from "@/server/requester";

/** Checks per address per minute: each one makes our server fetch a URL someone typed. */
const PER_MINUTE = 8;
const recent = new Map<string, number[]>();

function limited(key: string, nowMs: number): boolean {
  const times = (recent.get(key) ?? []).filter((t) => nowMs - t < 60_000);
  if (times.length >= PER_MINUTE) return true;
  times.push(nowMs);
  recent.set(key, times);
  if (recent.size > 5_000) recent.clear();
  return false;
}

/**
 * `?url`: whether a feed an owner wants to add reads as RSS or Atom from a public https host, with its newest headline.
 * The worker reads it through the same guards once the agent runs.
 */
export async function GET(request: Request): Promise<Response> {
  const url = (new URL(request.url).searchParams.get("url") ?? "").trim();
  if (!url || url.length > 300) return Response.json({ error: "bad-request" }, { status: 400 });
  if (limited(ipHash(request), Date.now())) return Response.json({ error: "rate-limited" }, { status: 429 });
  try {
    const items = await readOwnerFeed(url);
    if (items.length === 0) return Response.json({ error: "feed-empty" }, { status: 422 });
    const [newest] = items;
    return Response.json(
      {
        items: items.length,
        newest: newest ? { title: newest.title, publishedMs: newest.publishedMs } : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const code = error instanceof FeedRefused ? error.code : "feed-not-a-feed";
    return Response.json({ error: code }, { status: 422 });
  }
}
