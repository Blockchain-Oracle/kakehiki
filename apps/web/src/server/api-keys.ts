import { createHash, randomBytes } from "node:crypto";
import type { Network } from "@kakehiki/core";
import { schema } from "@kakehiki/db";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "./db";

/**
 * API keys for the outside-agent API and MCP server (A3): made by a signed-in owner, scoped to one network, shown
 * once. Only the SHA-256 is stored; the first characters tell keys apart in Settings.
 */
const PREFIX_LENGTH = 13;
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");

/** 32 random characters from 62: about 190 bits. */
function randomPart(): string {
  const bytes = randomBytes(48);
  let out = "";
  for (const b of bytes) {
    if (b >= 248) continue; // 248 = 62 × 4: keep the draw uniform
    out += ALPHABET[b % 62];
    if (out.length === 32) break;
  }
  return out.length === 32 ? out : randomPart();
}

export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  net: Network;
  drafts: number;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const view = (r: typeof schema.apiKeys.$inferSelect): ApiKeyView => ({
  id: r.id,
  name: r.name,
  prefix: r.prefix,
  net: r.net,
  drafts: r.drafts,
  createdAt: r.createdAt.toISOString(),
  lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
  revokedAt: r.revokedAt?.toISOString() ?? null,
});

/** Makes a key and returns it whole, the only time it exists outside the caller's hands. */
export async function createApiKey(
  net: Network,
  account: string,
  name: string,
): Promise<{ key: string; view: ApiKeyView }> {
  const key = `kk_${net === "testnet" ? "test" : "live"}_${randomPart()}`;
  const [row] = await db()
    .insert(schema.apiKeys)
    .values({ net, account, name, prefix: key.slice(0, PREFIX_LENGTH), hash: hashOf(key) })
    .returning();
  if (!row) throw new Error("api key not stored");
  return { key, view: view(row) };
}

export async function listApiKeys(net: Network, account: string): Promise<ApiKeyView[]> {
  const rows = await db()
    .select()
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.net, net), eq(schema.apiKeys.account, account)))
    .orderBy(desc(schema.apiKeys.createdAt));
  return rows.map(view);
}

export async function revokeApiKey(net: Network, account: string, id: string): Promise<boolean> {
  const rows = await db()
    .update(schema.apiKeys)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.apiKeys.id, id),
        eq(schema.apiKeys.net, net),
        eq(schema.apiKeys.account, account),
        isNull(schema.apiKeys.revokedAt),
      ),
    )
    .returning({ id: schema.apiKeys.id });
  return rows.length > 0;
}

/** The live key a request carries (`Authorization: Bearer kk_…`), or null. */
export async function keyOf(request: Request): Promise<typeof schema.apiKeys.$inferSelect | null> {
  const header = request.headers.get("authorization") ?? "";
  const key = header.match(/^Bearer\s+(kk_(?:test|live)_[0-9A-Za-z]{32})$/)?.[1];
  if (!key) return null;
  const [row] = await db()
    .select()
    .from(schema.apiKeys)
    .where(and(eq(schema.apiKeys.hash, hashOf(key)), isNull(schema.apiKeys.revokedAt)));
  return row ?? null;
}

/** Counts a draft against its key. */
export async function keyUsed(id: string): Promise<void> {
  await db()
    .update(schema.apiKeys)
    .set({ lastUsedAt: new Date(), drafts: sql`${schema.apiKeys.drafts} + 1` })
    .where(eq(schema.apiKeys.id, id));
}
