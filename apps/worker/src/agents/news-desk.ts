import { readFeeds } from "@kakehiki/agents";
import { type Db, schema } from "@kakehiki/db";

/** Reads the keyless RSS set once a minute into `news_items` (one row per link); every agent reads from there. */
export class NewsDesk {
  lastError: string | null = null;
  lastReadMs = 0;
  failed: string[] = [];

  constructor(private readonly db: Db) {}

  async tick(): Promise<void> {
    const { headlines, failed } = await readFeeds();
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
}
