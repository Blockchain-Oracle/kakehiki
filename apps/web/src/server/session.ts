import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { proto } from "@hiero-ledger/proto";
import { PublicKey } from "@hiero-ledger/sdk";
import { type EntityId, NETWORKS, type Network } from "@kakehiki/core";
import { accountInfo, accountKey } from "@kakehiki/hedera";
import { cookies } from "next/headers";
import { type Hex, isAddressEqual, verifyMessage } from "viem";
import { z } from "zod";

/**
 * Who owns what, proven once by a signed message: the owner of an agent signs a short challenge with the account's
 * own key (an EVM signature for the test account and EVM wallets, a Hedera `hedera_signMessage` signature map for
 * HashPack and Kabila), the server checks it against the key the mirror node shows for that account, and sets an
 * HttpOnly cookie that every owner-only route reads. Nothing is stored: the challenge and the cookie are both signed
 * with `KAKEHIKI_SESSION_SECRET`, so a server restart keeps everyone signed in and no table holds sessions.
 */

const COOKIE = "kk_owner";

/**
 * HIP-820's `hedera_signMessage`: the wallet signs the message with this prefix and returns a base64 SignatureMap.
 * Checked as @hashgraph/hedera-wallet-connect's own `verifyMessageSignature` does (its root import reads
 * `localStorage`, so it can't load on the server).
 */
function verifyHederaMessage(message: string, base64SignatureMap: string, publicKey: PublicKey): boolean {
  const map = proto.SignatureMap.decode(Buffer.from(base64SignatureMap, "base64"));
  const pair = map.sigPair?.[0];
  const signature = pair?.ed25519 ?? pair?.ECDSASecp256k1;
  if (!signature) return false;
  const prefixed = `\x19Hedera Signed Message:\n${message.length}${message}`;
  return publicKey.verify(Buffer.from(prefixed), signature);
}
const CHALLENGE_TTL_MS = 5 * 60_000;
export const SESSION_TTL_S = 7 * 24 * 3600;

function secret(): string {
  const value = process.env.KAKEHIKI_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("KAKEHIKI_SESSION_SECRET is not set");
  return value;
}

const mac = (purpose: string, text: string) =>
  createHmac("sha256", secret()).update(`${purpose}:${text}`).digest("base64url");

function sameMac(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export interface Owner {
  net: Network;
  accountId: EntityId;
  evmAddress: Hex | null;
}

/** The message to sign, and a ticket that proves the server wrote it (checked with the signature). */
export function challenge(
  net: Network,
  accountId: EntityId,
  nowMs = Date.now(),
): { message: string; ticket: string } {
  const message = [
    "Sign in to Kakehiki",
    `Account: ${accountId}`,
    `Network: ${net}`,
    `Issued: ${new Date(nowMs).toISOString()}`,
    `Nonce: ${randomBytes(12).toString("hex")}`,
    "This proves you own the account. It sends nothing and costs nothing.",
  ].join("\n");
  return { message, ticket: mac("challenge", message) };
}

const proofSchema = z.object({
  message: z.string().max(400),
  ticket: z.string().max(100),
  method: z.enum(["evm", "hedera"]),
  signature: z.string().max(4000),
});
export type Proof = z.infer<typeof proofSchema>;

function readChallenge(message: string): { net: Network; accountId: EntityId; issuedMs: number } | null {
  const line = (label: string) =>
    message
      .split("\n")
      .find((l) => l.startsWith(`${label}: `))
      ?.slice(label.length + 2);
  const net = z.enum(NETWORKS).safeParse(line("Network"));
  const accountId = line("Account");
  const issuedMs = Date.parse(line("Issued") ?? "");
  if (!net.success || !accountId || !/^0\.0\.\d+$/.test(accountId) || Number.isNaN(issuedMs)) return null;
  return { net: net.data, accountId: accountId as EntityId, issuedMs };
}

/** Checks a signed challenge against the account's key on the mirror node; the owner it proves, or why not. */
export async function verifyProof(input: unknown): Promise<{ owner: Owner } | { error: string }> {
  const parsed = proofSchema.safeParse(input);
  if (!parsed.success) return { error: "bad request" };
  const { message, ticket, method, signature } = parsed.data;
  if (!sameMac(mac("challenge", message), ticket)) return { error: "This sign-in wasn't issued here" };
  const read = readChallenge(message);
  if (!read) return { error: "bad request" };
  if (Date.now() - read.issuedMs > CHALLENGE_TTL_MS) return { error: "This sign-in expired: try again" };

  const info = await accountInfo(read.net, read.accountId);
  if (!info) return { error: "That account isn't on this network" };
  if (method === "evm") {
    if (!info.evmAddress) return { error: "This account has no EVM address to check against" };
    const valid = await verifyMessage({
      address: info.evmAddress,
      message,
      signature: signature as Hex,
    }).catch(() => false);
    if (!valid) return { error: "The signature isn't this account's" };
  } else {
    const key = await accountKey(read.net, read.accountId);
    if (!key) return { error: "This account's key can't sign alone (a key list or threshold)" };
    const publicKey =
      key.type === "ED25519" ? PublicKey.fromStringED25519(key.key) : PublicKey.fromStringECDSA(key.key);
    let valid = false;
    try {
      valid = verifyHederaMessage(message, signature, publicKey);
    } catch {
      valid = false;
    }
    if (!valid) return { error: "The signature isn't this account's" };
  }
  return { owner: { net: read.net, accountId: read.accountId, evmAddress: info.evmAddress } };
}

const sessionSchema = z.object({
  net: z.enum(NETWORKS),
  accountId: z.string().regex(/^0\.0\.\d+$/),
  evmAddress: z
    .string()
    .regex(/^0x[0-9a-f]{40}$/)
    .nullable(),
  exp: z.number(),
});

/** Every account this browser has signed in as, one per network (a person can hold a test account and a wallet). */
async function readAll(): Promise<z.infer<typeof sessionSchema>[]> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return [];
  const [body, signature] = raw.split(".");
  if (!body || !signature || !sameMac(mac("session", body), signature)) return [];
  try {
    const list = z.array(sessionSchema).parse(JSON.parse(Buffer.from(body, "base64url").toString()));
    const nowS = Date.now() / 1000;
    return list.filter((s) => s.exp > nowS);
  } catch {
    return [];
  }
}

async function writeAll(list: z.infer<typeof sessionSchema>[]): Promise<void> {
  const jar = await cookies();
  if (list.length === 0) {
    jar.delete(COOKIE);
    return;
  }
  const body = Buffer.from(JSON.stringify(list)).toString("base64url");
  jar.set(COOKIE, `${body}.${mac("session", body)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_S,
  });
}

/** Adds a proven owner to this browser's sessions (replacing an older one for the same account). */
export async function signIn(owner: Owner): Promise<void> {
  const list = (await readAll()).filter((s) => !(s.net === owner.net && s.accountId === owner.accountId));
  list.push({
    ...owner,
    evmAddress: owner.evmAddress?.toLowerCase() ?? null,
    exp: Date.now() / 1000 + SESSION_TTL_S,
  });
  await writeAll(list.slice(-6));
}

export async function signOut(net: Network, accountId: string): Promise<void> {
  await writeAll((await readAll()).filter((s) => !(s.net === net && s.accountId === accountId)));
}

/** The accounts this browser has proven it owns. */
export async function owners(): Promise<Owner[]> {
  return (await readAll()).map((s) => ({
    net: s.net,
    accountId: s.accountId as EntityId,
    evmAddress: (s.evmAddress as Hex | null) ?? null,
  }));
}

/** True when this browser has proven it owns `accountId` on `net`. */
export async function owns(net: Network, accountId: string | null | undefined): Promise<Owner | null> {
  if (!accountId) return null;
  return (await owners()).find((o) => o.net === net && o.accountId === accountId) ?? null;
}

/** For routes keyed by an EVM owner (an `AgentPolicy` owner address). */
export function sameEvm(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && isAddressEqual(a as Hex, b as Hex);
}
