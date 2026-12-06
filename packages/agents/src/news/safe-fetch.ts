import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** A feed an owner typed is fetched by our servers: only public https hosts, few redirects, a small body, a timeout. */
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 2;
const TIMEOUT_MS = 10_000;

export class FeedRefused extends Error {
  constructor(
    readonly code:
      | "feed-not-https"
      | "feed-private-host"
      | "feed-unreachable"
      | "feed-too-big"
      | "feed-not-a-feed",
  ) {
    super(code);
  }
}

/** Loopback, private, link-local (cloud metadata), CGNAT, multicast and reserved ranges, IPv4 and IPv6. */
function privateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return privateAddress(v6.slice(7));
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb") ||
    v6.startsWith("ff")
  );
}

async function checkHost(url: URL): Promise<void> {
  if (url.protocol !== "https:") throw new FeedRefused("feed-not-https");
  if (url.username || url.password) throw new FeedRefused("feed-private-host");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal"))
    throw new FeedRefused("feed-private-host");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addresses.length === 0) throw new FeedRefused("feed-unreachable");
  if (addresses.some((a) => privateAddress(a.address))) throw new FeedRefused("feed-private-host");
}

/** The feed's text, or a refusal: every hop's host checked before it is fetched, the body cut off past 1.5 MB. */
export async function fetchFeedSafely(raw: string): Promise<string> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FeedRefused("feed-unreachable");
  }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await checkHost(url);
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        headers: {
          "user-agent": "kakehiki-news/1.0 (+headlines only)",
          accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new FeedRefused("feed-unreachable");
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new FeedRefused("feed-unreachable");
      url = new URL(next, url);
      continue;
    }
    if (!res.ok || !res.body) throw new FeedRefused("feed-unreachable");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new FeedRefused("feed-too-big");
      }
      chunks.push(value);
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
  }
  throw new FeedRefused("feed-unreachable");
}
