import { createHash } from "node:crypto";
import { zstdCompressSync } from "node:zlib";
import {
  Client,
  PrivateKey,
  TopicCreateTransaction,
  TopicId,
  TopicMessageSubmitTransaction,
} from "@hiero-ledger/sdk";
import type { EntityId, Network } from "@kakehiki/core";

/**
 * Agent identity on Hedera, written by us on the ledger SDK (D18), from the HOL standards' own rules:
 * - HCS-1 files (the picture, and the HCS-11 profile itself): a topic whose memo is `<sha256>:zstd:base64`, with a
 *   submit key and no admin key; the file zstd-compressed, base64, split into messages `{"o": i, "c": chunk}` of at
 *   most 1,024 bytes, the first chunk prefixed `data:<mime>;base64,`; read back as `hcs://1/<topic>`.
 * - HCS-14 UAID (`uaid:aid:…`): Base58 of the SHA-384 of the canonical JSON of six fields (registry, name, version,
 *   protocol, nativeId, skills), then `;uid=0;registry=…;proto=hcs-10;nativeId=hedera:<network>:<account>`.
 * - HCS-11 profile (type 1, AI agent) with `uaid`, `display_name`, `bio`, `profileImage`, `outboundTopicId` (its
 *   decision topic, which carries the HCS-10 outbound memo), pointed to by the account memo `hcs-11:hcs://1/<topic>`.
 */

const CHUNK_PAYLOAD = 900;
const UAID_REGISTRY = "kakehiki";
const UAID_VERSION = "1.0.0";
const UAID_PROTOCOL = "hcs-10";

export function agentClient(network: Network, accountId: EntityId, key: PrivateKey): Client {
  const client = network === "mainnet" ? Client.forMainnet() : Client.forTestnet();
  return client.setOperator(accountId, key).setMaxAttempts(30);
}

/** A topic only `submitKey` can write to and nobody can change (no admin key). */
export async function createAgentTopic(
  client: Client,
  submitKey: PrivateKey,
  memo: string,
): Promise<EntityId> {
  const response = await new TopicCreateTransaction()
    .setTopicMemo(memo)
    .setSubmitKey(submitKey.publicKey)
    .execute(client);
  const receipt = await response.getReceipt(client);
  if (!receipt.topicId) throw new Error(`TopicCreate returned no topic (${receipt.status.toString()})`);
  return receipt.topicId.toString() as EntityId;
}

/** The HCS-1 messages for a file, in order. */
export function hcs1Chunks(bytes: Uint8Array, mime: string): { memo: string; messages: string[] } {
  const sha = createHash("sha256").update(bytes).digest("hex");
  const packed = `data:${mime};base64,${Buffer.from(zstdCompressSync(bytes)).toString("base64")}`;
  const messages: string[] = [];
  for (let o = 0, i = 0; i < packed.length; o += 1, i += CHUNK_PAYLOAD)
    messages.push(JSON.stringify({ o, c: packed.slice(i, i + CHUNK_PAYLOAD) }));
  return { memo: `${sha}:zstd:base64`, messages };
}

/** Writes a file as HCS-1 from the agent's own account; returns `hcs://1/<topic>`. */
export async function writeHcs1(
  client: Client,
  key: PrivateKey,
  bytes: Uint8Array,
  mime: string,
): Promise<{ topicId: EntityId; hrl: string; messages: number }> {
  const { memo, messages } = hcs1Chunks(bytes, mime);
  const topicId = await createAgentTopic(client, key, memo);
  for (const message of messages) {
    const response = await new TopicMessageSubmitTransaction()
      .setTopicId(TopicId.fromString(topicId))
      .setMessage(message)
      .setMaxChunks(1)
      .execute(client);
    await response.getReceipt(client);
  }
  return { topicId, hrl: `hcs://1/${topicId}`, messages: messages.length };
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes: Uint8Array): string {
  let n = BigInt(`0x${Buffer.from(bytes).toString("hex") || "0"}`);
  let out = "";
  while (n > 0n) {
    out = BASE58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = `1${out}`;
  }
  return out;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

/** HCS-14's UAID for an agent's Hedera account (AID target: computed locally, nothing published). */
export function agentUaid(network: Network, accountId: EntityId, name: string): string {
  const nativeId = `hedera:${network}:${accountId}`;
  const fields = {
    registry: UAID_REGISTRY,
    name,
    version: UAID_VERSION,
    protocol: UAID_PROTOCOL,
    nativeId,
    skills: [0],
  };
  const id = base58(createHash("sha384").update(canonical(fields)).digest());
  return `uaid:aid:${id};uid=0;registry=${UAID_REGISTRY};proto=${UAID_PROTOCOL};nativeId=${nativeId}`;
}

export interface ProfileInput {
  name: string;
  bio: string;
  uaid: string;
  pictureHrl: string;
  decisionTopicId: EntityId;
  kind: string;
  owner: EntityId;
  appUrl: string;
}

/** The HCS-11 profile (type 1, AI agent). */
export function agentProfile(p: ProfileInput): Uint8Array {
  const profile = {
    version: "1.0",
    type: 1,
    display_name: p.name,
    uaid: p.uaid,
    alias: p.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .slice(0, 32),
    bio: p.bio,
    profileImage: p.pictureHrl,
    outboundTopicId: p.decisionTopicId,
    properties: { platform: "kakehiki", kind: p.kind, owner: p.owner, home: p.appUrl },
    aiAgent: { type: 1, capabilities: [0, 7], model: "gpt-6.2-sol", creator: p.owner },
  };
  return new TextEncoder().encode(JSON.stringify(profile));
}

export const DECISION_TOPIC_MEMO = "hcs-10:0:0:1";

export function keyFromRaw(raw: Uint8Array): PrivateKey {
  return PrivateKey.fromBytesECDSA(raw);
}
