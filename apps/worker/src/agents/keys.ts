import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { randomBytes } from "@noble/ciphers/utils.js";

/**
 * Agents' keys at rest (PLAN §2, D17): each ECDSA key is sealed with XChaCha20-Poly1305 under one master key that lives
 * only in the worker's environment (`KAKEHIKI_AGENT_MASTER_KEY`, 32 bytes hex). The agent's id is bound in as
 * associated data, so a sealed key copied onto another agent's row won't open. A key is opened only inside the
 * signer, for the moment it signs; it is never logged, never sent to the model, never sent to a browser.
 */
const MASTER_ENV = "KAKEHIKI_AGENT_MASTER_KEY";
const NONCE_BYTES = 24;

function master(): Uint8Array {
  const hex = process.env[MASTER_ENV]?.replace(/^0x/, "");
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error(`${MASTER_ENV} must be 32 bytes of hex`);
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

export function hasMasterKey(): boolean {
  return /^(0x)?[0-9a-fA-F]{64}$/.test(process.env[MASTER_ENV] ?? "");
}

export interface Sealed {
  ciphertext: Uint8Array;
  nonce: Uint8Array;
}

/** Seals a raw 32-byte private key for agent `agentId`. */
export function sealKey(agentId: string, rawKey: Uint8Array): Sealed {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = xchacha20poly1305(master(), nonce, new TextEncoder().encode(agentId));
  return { ciphertext: cipher.encrypt(rawKey), nonce };
}

/** Opens agent `agentId`'s key; throws if the master key, the agent or the bytes don't match. */
export function openKey(agentId: string, sealed: Sealed): Uint8Array {
  const cipher = xchacha20poly1305(master(), sealed.nonce, new TextEncoder().encode(agentId));
  return cipher.decrypt(sealed.ciphertext);
}
