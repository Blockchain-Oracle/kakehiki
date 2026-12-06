import { readFeeds, readOwnerFeed } from "@kakehiki/agents";
import { type Db, schema } from "@kakehiki/db";
import { and, inArray, isNull, sql } from "drizzle-orm";

/** Reads the keyless RSS set once a minute into `news_items` (one row per link); every agent reads from there. */
export class NewsDesk {
  lastError: string | null = null;
  lastReadMs = 0;
  failed: string[] = [];

  constructor(private readonly db: Db) {}

  async tick(): Promise<void> {
    const read = await readFeeds();
    const headlines = read.headlines;
    const failed: string[] = [...read.failed];
    const owners = await this.ownerFeeds();
    for (const url of owners) {
      try {
        headlines.push(...(await readOwnerFeed(url)));
      } catch {
        failed.push(`feed:${url}`);
      }
    }
    this.failed = failed;
    if (headlines.length > 0)
      await this.db
        .insert(schema.newsItems)
        .values(
          headlines.map((h) => ({
            id: h.id,
            source: h.source,
            title: h.title,
            link: h.link,
            publishedAt: new Date(h.publishedMs),
            assets: h.assets,
          })),
        )
        .onConflictDoNothing();
    this.lastReadMs = Date.now();
  }

  /** The feeds owners added to agents still running, each read once whoever added it. */
  private async ownerFeeds(): Promise<string[]> {
    const rows = await this.db
      .select({ feeds: sql<string[] | null>`${schema.agents.settings}->'inputs'->'feeds'` })
      .from(schema.agents)
      .where(and(inArray(schema.agents.state, ["active", "paused"]), isNull(schema.agents.deletedAt)));
    return [...new Set(rows.flatMap((r) => (Array.isArray(r.feeds) ? r.feeds : [])))].slice(0, 50);
  }
}
