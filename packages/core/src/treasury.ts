import { z } from "zod";
import type { EntityId } from "./ids";
import type { Network } from "./networks";

/*
 * Treasuries (flows/defi-jobs.md §4, acceptance/S06.md): a native Hedera account whose key is a threshold of its
 * owners' keys; every move is a scheduled transaction the owners sign, and the network runs it the moment enough
 * have. No contract holds the money.
 */

export const TREASURY = {
  nameMin: 3,
  nameMax: 32,
  /** Owners, the creator included. */
  minOwners: 2,
  maxOwners: 5,
  /** A proposal waits this long by default; owners pick between the bounds (HIP-423's limit is 62 days). */
  expiry: { minS: 3_600, maxS: 7 * 86_400, defaultS: 86_400 },
  /**
   * What each step costs, measured on testnet (spike.md #16): a schedule whose move is a contract call (a swap) costs
   * 2.15 HBAR to create whatever its gas; a transfer, allowance or key change about 0.215. Signing is $0.001; creating
   * the account about $0.05.
   */
  fees: { createUsd: 0.05, scheduleCallHbar: 2.15, scheduleHbar: 0.22, signUsd: 0.001, cancelUsd: 0.001 },
  /**
   * Gas for a scheduled swap: the router's multicall measured at ≈ 900,000 (House, 5 Dec), plus ≈ 760,000 the first
   * time USDC arrives and the account associates it on the way in (research/03 §1.3 pitfalls).
   */
  swapGas: 1_900_000,
  /** The least out a swap accepts: the oracle's price less this, fixed when it is proposed. */
  slippageBps: 100,
  /** HBAR a proposal by hand leaves in the treasury, for the fee of the move it schedules (≈ 0.8 HBAR for a swap). */
  keepHbar: 1,
  /** A USDC → HBAR swap needs the treasury's allowance to the router: proposed at this, in dollars, when short. */
  defaultAllowanceUsd: 50,
} as const;

/**
 * The app's cancel key (ECDSA, compressed public key hex): its private half is only in the worker
 * (`TREASURY_CANCEL_KEY_<NET>`), which signs a delete when a signed-in owner asks; generated 6 Dec 2026.
 */
export const TREASURY_CANCEL_KEY: Record<Network, string> = {
  testnet: "02c9ab08ddedca338262efe6ad78ad714c81c3a076b40229cf59c855d6fcd9c893",
  mainnet: "03b6bd049d633bafbdc6a1186b05e65463add9163ec9cdcddba111067fed2e9efe",
};

export const KEY_TYPES = ["ED25519", "ECDSA_SECP256K1"] as const;
export type OwnerKeyType = (typeof KEY_TYPES)[number];

const entityId = z.string().regex(/^0\.0\.\d+$/) as unknown as z.ZodType<EntityId>;

export const treasuryOwnerSchema = z.object({
  accountId: entityId,
  keyType: z.enum(KEY_TYPES),
  /** The public key, raw hex, as the mirror node shows it. */
  key: z.string().regex(/^[0-9a-f]{64,66}$/),
});
export type TreasuryOwner = z.infer<typeof treasuryOwnerSchema>;

/** Who may cancel a proposal besides its proposer: the app (for any signed-in owner) or one owner's own wallet. */
export const cancelBySchema = z.union([z.literal("app"), entityId]);
export type CancelBy = z.infer<typeof cancelBySchema>;

/** What the stepper sends with the created account's transaction id: checked against the mirror before it is listed. */
export const treasuryCreateSchema = z.object({
  net: z.enum(["testnet", "mainnet"]),
  txId: z.string().regex(/^0\.0\.\d+@\d+\.\d+$/),
  name: z.string().trim().min(TREASURY.nameMin).max(TREASURY.nameMax),
  owners: z.array(entityId).min(TREASURY.minOwners).max(TREASURY.maxOwners),
  threshold: z.number().int().min(1).max(TREASURY.maxOwners),
  cancelBy: cancelBySchema,
});
export type TreasuryCreate = z.infer<typeof treasuryCreateSchema>;

/** A proposal's move, as decoded from the schedule's own body on the mirror node (never as its proposer described it). */
export type ProposalMove =
  | { kind: "hbar"; to: EntityId; tinybars: string }
  | { kind: "usdc"; to: EntityId; units: string }
  | {
      kind: "swap";
      from: "HBAR" | "USDC";
      /** Tinybars (HBAR in) or USDC base units (USDC in). */
      amountIn: string;
      /** USDC base units (HBAR in) or WHBAR base units, 8 decimals (USDC in). */
      minOut: string;
      deadlineS: number;
    }
  | { kind: "allowance"; spender: EntityId; units: string }
  | {
      kind: "owners";
      keys: string[];
      threshold: number;
      /** The accounts behind those keys, each checked on the mirror when the proposal was listed. */
      accounts?: TreasuryOwner[];
    }
  | { kind: "unknown"; why: string };

/** An owner's signature on a proposal: natively (`ScheduleSign` or the create) or from an EVM wallet (HIP-755). */
export interface ProposalSignature {
  accountId: EntityId;
  atS: number;
  via: "native" | "evm";
}

export const PROPOSAL_STATES = ["waiting", "executed", "failed", "expired", "cancelled"] as const;
export type ProposalState = (typeof PROPOSAL_STATES)[number];

/** A proposal's state from the mirror's schedule: run, deleted, past its expiry, or still waiting. */
export function proposalStateOf(
  s: { executedAtS: number | null; deleted: boolean; expiresAtS: number; innerResult: string | null },
  nowS: number,
): ProposalState {
  if (s.executedAtS !== null) return s.innerResult && s.innerResult !== "SUCCESS" ? "failed" : "executed";
  if (s.deleted) return "cancelled";
  // The mirror never marks a schedule expired: past `expiration_time` with no execution it won't run.
  if (nowS >= s.expiresAtS) return "expired";
  return "waiting";
}

/**
 * Owners who have signed and when: by their key among the schedule's signatures, or by their account among the
 * HIP-755 signers (an EVM wallet's `signSchedule()`). Each owner counted once, whatever else signed.
 */
export function ownersSigned(
  owners: readonly TreasuryOwner[],
  signers: readonly { key: string; atS: number }[],
  evmSigners: readonly { accountId: string; atS: number }[] = [],
): { owner: TreasuryOwner; atS: number; via: "native" | "evm" }[] {
  const out: { owner: TreasuryOwner; atS: number; via: "native" | "evm" }[] = [];
  for (const owner of owners) {
    const native = signers.find((s) => s.key.toLowerCase() === owner.key.toLowerCase());
    const evm = evmSigners.find((s) => s.accountId === owner.accountId);
    if (native) out.push({ owner, atS: native.atS, via: "native" });
    else if (evm) out.push({ owner, atS: evm.atS, via: "evm" });
  }
  return out;
}

/** A swap proposal's size: dollars at the HBAR price it was proposed at, and HBAR. Any other move sizes zero. */
export function swapSizeOf(
  move: ProposalMove,
  quote: { usdPerHbar: number } | null,
): { usd: number; hbar: number } {
  if (move.kind !== "swap") return { usd: 0, hbar: 0 };
  const price = quote?.usdPerHbar ?? 0;
  if (move.from === "USDC") {
    const usd = Number(move.amountIn) / 1e6;
    return { usd, hbar: price > 0 ? usd / price : 0 };
  }
  const hbar = Number(move.amountIn) / 1e8;
  return { usd: hbar * price, hbar };
}

/**
 * What a Treasury agent's day cap and budget have used: its swaps waiting or executed, in dollars (one that expired,
 * failed or was cancelled moved nothing). The day is the last 24 hours.
 */
export function treasuryCapsUsed(
  proposals: readonly {
    state: ProposalState;
    move: ProposalMove;
    quote: { usdPerHbar: number } | null;
    createdAtMs: number;
  }[],
  nowMs: number,
): { dayUsd: number; totalUsd: number } {
  let dayUsd = 0;
  let totalUsd = 0;
  for (const p of proposals) {
    if (p.state !== "waiting" && p.state !== "executed") continue;
    const { usd } = swapSizeOf(p.move, p.quote);
    totalUsd += usd;
    if (p.createdAtMs >= nowMs - 86_400_000) dayUsd += usd;
  }
  return { dayUsd, totalUsd };
}

/** The Treasury agent's terms (flows/agents.md: the treasury, target mix, drift trigger, max move, news). */
export const TREASURY_AGENT = {
  defaultTargetUsdcPct: 60,
  defaultDriftPct: 10,
  minDriftPct: 2,
  maxDriftPct: 50,
  defaultMaxMoveUsd: 5,
  /** A proposal moves at most this; the same ceiling as any agent's size per action. */
  maxMoveUsd: 100,
  /** It looks at the treasury this often; prices of a treasury mix don't need a 60-second agent. */
  checkEveryS: 300,
  /** A move smaller than this isn't worth a 2.15-HBAR proposal. */
  minMoveUsd: 0.5,
  /** It keeps this much HBAR in the treasury for the fees of executing what owners sign. */
  keepHbar: 3,
  /** After it holds on a drift (the model's call) or can't act, it writes that again only after this long. */
  quietS: 3_600,
} as const;

/**
 * The Treasury agent's own account pays for its proposals: 2.15 HBAR for each swap it proposes (spike.md #16) and its
 * two HCS records. It starts with two proposals' worth and can't act under one.
 */
export const TREASURY_FLOAT = {
  startHbar: 5,
  topUpBelowHbar: 2.5,
  topUpToHbar: 5,
  minToActHbar: 2.3,
} as const;

/**
 * A proposal's move in one sentence, from what the chain says it does: the Treasury screens and the push that asks
 * for a signature say the same words. Amounts come in already formatted by the surface.
 */
export const TREASURY_MOVE_COPY = {
  hbar: (amount: string, to: string) => `Send ${amount} HBAR to ${to}`,
  usdc: (amount: string, to: string) => `Send ${amount} USDC to ${to}`,
  swapHbar: (amount: string, min: string) => `Swap ${amount} HBAR to USDC on SaucerSwap · min ${min} USDC`,
  swapUsdc: (amount: string, min: string) => `Swap ${amount} USDC to HBAR on SaucerSwap · min ${min} HBAR`,
  allowance: (amount: string) => `Let SaucerSwap's router spend up to ${amount} USDC`,
  owners: (n: number, t: number) =>
    `Change the owners to ${n} ${n === 1 ? "account" : "accounts"} · ${t} of ${n}`,
  unknown: "Unrecognised move · don't sign",
} as const;

const twoPlaces = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** The sentence with plain amounts (HBAR and USDC to two places), for surfaces without the web's formatters. */
export function moveWords(move: ProposalMove): string {
  const M = TREASURY_MOVE_COPY;
  const hbar = (t: string) => twoPlaces(Number(t) / 1e8);
  const usdc = (u: string) => twoPlaces(Number(u) / 1e6);
  switch (move.kind) {
    case "hbar":
      return M.hbar(hbar(move.tinybars), move.to);
    case "usdc":
      return M.usdc(usdc(move.units), move.to);
    case "swap":
      return move.from === "HBAR"
        ? M.swapHbar(hbar(move.amountIn), usdc(move.minOut))
        : M.swapUsdc(usdc(move.amountIn), hbar(move.minOut));
    case "allowance":
      return M.allowance(usdc(move.units));
    case "owners":
      return M.owners(move.keys.length, move.threshold);
    case "unknown":
      return M.unknown;
  }
}
