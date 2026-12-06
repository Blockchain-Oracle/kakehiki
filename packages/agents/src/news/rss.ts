import { ASSET_WORDS, ASSETS, type Asset, NEWS_SOURCES, type NewsSourceId, sha256 } from "@kakehiki/core";
import { XMLParser } from "fast-xml-parser";
import { FeedRefused, fetchFeedSafely } from "./safe-fetch";

/** A built-in source's id, or `feed:<url>` for a feed its owner added. */
export type HeadlineSource = NewsSourceId | `feed:${string}`;

/** The source id an owner's feed is stored and matched under. */
export const feedSource = (url: string): `feed:${string}` => `feed:${url}`;

/** One headline as the agents read it: source, title, link and time only (never the article). */
export interface Headline {
  id: string;
  source: HeadlineSource;
  title: string;
  link: string;
  publishedMs: number;
  assets: Asset[];
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text" });
const FETCH_TIMEOUT_MS = 10_000;

function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object" && "#text" in value)
    return String((value as { "#text": unknown })["#text"]);
  return "";
}

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&#8216;|&lsquo;/g, "‘")
    .replace(/&#8220;|&ldquo;/g, "“")
    .replace(/&#8221;|&rdquo;/g, "”")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&#8212;|&mdash;/g, "—")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** Which of our assets a headline is about, by the words in it. */
export function assetsOf(title: string): Asset[] {
  return ASSETS.filter((asset) => ASSET_WORDS[asset].test(title));
}

/** Parses an RSS 2.0 or Atom document into headlines (newest first). */
export async function parseFeed(source: HeadlineSource, xml: string): Promise<Headline[]> {
  const doc = parser.parse(xml) as Record<string, unknown>;
  const channel = (doc.rss as { channel?: unknown } | undefined)?.channel as
    | Record<string, unknown>
    | undefined;
  const feed = doc.feed as Record<string, unknown> | undefined;
  const raw = channel?.item ?? feed?.entry ?? [];
  const items = (Array.isArray(raw) ? raw : [raw]) as Record<string, unknown>[];
  const out: Headline[] = [];
  for (const item of items) {
    const title = decode(text(item.title));
    const linkRaw = item.link;
    const link =
      typeof linkRaw === "object" && linkRaw && "@_href" in linkRaw
        ? String((linkRaw as { "@_href": unknown })["@_href"])
        : decode(text(linkRaw) || text(item.guid));
    const when = Date.parse(text(item.pubDate) || text(item.published) || text(item.updated));
    if (!title || !link.startsWith("http") || !Number.isFinite(when)) continue;
    out.push({
      id: (await sha256(link)).slice(2, 18),
      source,
      title: title.slice(0, 240),
      link,
      publishedMs: when,
      assets: assetsOf(title),
    });
  }
  return out.sort((a, b) => b.publishedMs - a.publishedMs);
}

/** Reads every source once; a source that fails is skipped and named. */
export async function readFeeds(
  sources: readonly NewsSourceId[] = NEWS_SOURCES.map((s) => s.id),
): Promise<{ headlines: Headline[]; failed: NewsSourceId[] }> {
  const failed: NewsSourceId[] = [];
  const results = await Promise.all(
    NEWS_SOURCES.filter((s) => sources.includes(s.id)).map(async (s) => {
      try {
        const res = await fetch(s.url, {
          headers: {
            "user-agent": "kakehiki-news/1.0 (+headlines only)",
            accept: "application/rss+xml, application/xml, text/xml",
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`${res.status}`);
        return await parseFeed(s.id, await res.text());
      } catch {
        failed.push(s.id);
        return [];
      }
    }),
  );
  const seen = new Set<string>();
  const headlines = results
    .flat()
    .filter((h) => {
      if (seen.has(h.id)) return false;
      seen.add(h.id);
      return true;
    })
    .sort((a, b) => b.publishedMs - a.publishedMs);
  return { headlines, failed };
}

/** An owner's feed, fetched through the guards (public https hosts only): its headlines, newest first. */
export async function readOwnerFeed(url: string): Promise<Headline[]> {
  const xml = await fetchFeedSafely(url);
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml.slice(0, 4000))) throw new FeedRefused("feed-not-a-feed");
  return parseFeed(feedSource(url), xml);
}
