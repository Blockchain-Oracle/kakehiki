import { createHash } from "node:crypto";

/**
 * Who is asking, as little as we need to know it: a salted hash of the caller's IP address, never the address itself
 * (Privacy page). The address is the last `x-forwarded-for` entry, the one our own proxy (Traefik, the only hop) added:
 * an earlier entry is whatever the caller chose to send. Caps test accounts, voice minutes and API reads.
 */
export function ipHash(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const ip = forwarded || request.headers.get("x-real-ip") || "unknown";
  const salt = process.env.KAKEHIKI_IP_SALT;
  if (!salt) throw new Error("KAKEHIKI_IP_SALT is not set");
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

/** A judge code lifts the per-IP limit (never a shared account). Codes live in the server's environment. */
export function validJudgeCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const codes = (process.env.KAKEHIKI_JUDGE_CODES ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  return codes.includes(code) ? code : null;
}

/**
 * The browser behind a request, as a hash of the random ID it sends in a header: it owns that browser's Activity rows
 * and their locks. Null when the header is missing or malformed.
 */
export function browserOf(request: Request): string | null {
  const id = request.headers.get("x-kakehiki-browser");
  if (!id || id.length < 8 || id.length > 64) return null;
  return createHash("sha256").update(`browser:${id}`).digest("hex");
}
