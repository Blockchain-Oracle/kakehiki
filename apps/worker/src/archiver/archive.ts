import type { Client } from "@hiero-ledger/sdk";
import { ASSETS, type Asset, type Network, PRICE_RULES, SUPRA_PAIRS } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { sdkClient, submitTopicMessage } from "@kakehiki/hedera";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { bytesToHex, hexToBytes, keccak256 } from "viem";
import type { Market, Role } from "../market";
import type { ProofStore } from "../prices/proof-store";

const S = 1000;
const GRID_MS = PRICE_RULES.gridS * S;
/** Boundaries still worth acting on: a price can be submitted until T + 9.5 min. */
const LOOKBACK_MS = PRICE_RULES.submitUntilS * S;
/** Post to HCS once the window [T, T + 5 s] has closed and every pair's first observation is in. */
const POST_AFTER_MS = PRICE_RULES.windowMs + 2 * S;

export interface ArchiveHealth {
  lastArchivedBoundaryMs: number | null;
  lastPosted: { boundaryMs: number; mode: "full" | "hash"; sequence: number; atMs: number } | null;
  lastError: { atMs: number; message: string } | null;
}

/**
 * The archiver's record (D39). Per pair, the first observation in every boundary's window [T, T + 5 s], with the
 * full signed proof, in Postgres, whether or not anyone traded. Then one HCS message per boundary on the
 * archiver's own topic: the full proof bytes when a round needs that boundary (or someone asked for it), a hash
 * otherwise; a boundary that gains positions after its hash went out is posted again in full while its price can
 * still be submitted. Anyone can rebuild every recorded price from the topic alone.
 */
export class Archive {
  readonly health: ArchiveHealth = { lastArchivedBoundaryMs: null, lastPosted: null, lastError: null };
  private readonly client: Client | null;
  private busy = false;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly market: Market | null,
    private readonly role: Role,
    private readonly store: ProofStore,
  ) {
    this.client = role.topicId ? sdkClient(role) : null;
    if (!role.topicId) console.warn(`[archive:${network}] no topic set: proofs go to Postgres only`);
  }

  close(): void {
    this.client?.close();
  }

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = Date.now();
      const latest = Math.floor(now / GRID_MS) * GRID_MS;
      for (
        let boundary = latest - Math.floor(LOOKBACK_MS / GRID_MS) * GRID_MS;
        boundary <= latest;
        boundary += GRID_MS
      ) {
        if (boundary > now) continue;
        await this.capture(boundary);
        if (this.client && now >= boundary + POST_AFTER_MS) await this.post(boundary);
      }
      this.health.lastError = null;
    } catch (error) {
      this.health.lastError = {
        atMs: Date.now(),
        message: error instanceof Error ? error.message : String(error),
      };
      console.error(`[archive:${this.network}]`, this.health.lastError.message);
    } finally {
      this.busy = false;
    }
  }

  /** Stores each pair's first observation in the window, or an earlier one than stored (a restart mid-window). */
  private async capture(boundaryMs: number): Promise<void> {
    for (const asset of ASSETS) {
      const sighting = this.store.first(
        SUPRA_PAIRS[asset],
        boundaryMs,
        boundaryMs + PRICE_RULES.windowMs + 1,
      );
      if (!sighting) continue;
      const row = {
        observedMs: sighting.observation.timestampMs,
        price: sighting.observation.price,
        decimals: sighting.observation.decimals,
        proof: hexToBytes(sighting.proofBytes),
        proofHash: keccak256(sighting.proofBytes),
      };
      const written = await this.db
        .insert(schema.boundaryProofs)
        .values({ net: this.network, boundaryMs, asset, ...row })
        .onConflictDoUpdate({
          target: [schema.boundaryProofs.net, schema.boundaryProofs.boundaryMs, schema.boundaryProofs.asset],
          // Only an earlier observation replaces a stored one, and a posted message stays what it was.
          set: { ...row, hcsTopicId: null, hcsSequence: null, hcsMode: null },
          setWhere: sql`${schema.boundaryProofs.observedMs} > excluded.observed_ms and ${schema.boundaryProofs.hcsMode} is null`,
        })
        .returning({ asset: schema.boundaryProofs.asset });
      if (written.length > 0) this.health.lastArchivedBoundaryMs = boundaryMs;
    }
  }

  /** One message per boundary; upgraded from a hash to the full proofs once a round needs it. */
  private async post(boundaryMs: number): Promise<void> {
    const { boundaryProofs } = schema;
    const rows = await this.db
      .select()
      .from(boundaryProofs)
      .where(and(eq(boundaryProofs.net, this.network), eq(boundaryProofs.boundaryMs, boundaryMs)));
    if (rows.length === 0) return;
    const needed = await this.isNeeded(boundaryMs);
    const mode: "full" | "hash" = needed ? "full" : "hash";
    const pending = rows.filter((r) => r.hcsMode === null || (mode === "full" && r.hcsMode === "hash"));
    if (pending.length === 0 || !this.client || !this.role.topicId) return;

    const proofs = [...new Set(rows.map((r) => bytesToHex(r.proof)))];
    const message = {
      kind: "kakehiki.boundary",
      v: 1,
      net: this.network,
      boundaryS: boundaryMs / S,
      mode,
      observations: rows.map((r) => ({
        asset: r.asset,
        pair: SUPRA_PAIRS[r.asset as Asset],
        observedMs: r.observedMs,
        price: r.price.toString(),
        decimals: r.decimals,
        proof: proofs.indexOf(bytesToHex(r.proof)),
      })),
      ...(mode === "full" ? { proofs } : { proofHashes: proofs.map((p) => keccak256(p)) }),
    };
    const at = new Date(boundaryMs).toISOString().slice(11, 19);
    console.log(
      `[archive:${this.network}] ${at}: posting ${mode} (${rows.length} pairs, ${proofs.length} proofs)`,
    );
    const submitted = await submitTopicMessage(this.client, this.role.topicId, JSON.stringify(message));
    console.log(
      `[archive:${this.network}] ${at}: ${this.role.topicId} #${submitted.sequence} (${submitted.chunks} chunks)`,
    );
    await this.db
      .update(boundaryProofs)
      .set({ hcsTopicId: this.role.topicId, hcsSequence: submitted.sequence, hcsMode: mode })
      .where(
        and(
          eq(boundaryProofs.net, this.network),
          eq(boundaryProofs.boundaryMs, boundaryMs),
          or(isNull(boundaryProofs.hcsMode), eq(boundaryProofs.hcsMode, "hash")),
        ),
      );
    this.health.lastPosted = { boundaryMs, mode, sequence: submitted.sequence, atMs: Date.now() };
    await this.db
      .insert(schema.activity)
      .values({
        net: this.network,
        clientRef: `${this.network}:${submitted.transactionId}`,
        account: this.role.accountId,
        actor: "keeper",
        surface: "worker",
        action: "archive_boundary",
        state: "done",
        txId: submitted.transactionId,
        objectRef: `boundary:${boundaryMs / S}`,
        detail: {
          role: "archiver",
          mode,
          topicId: this.role.topicId,
          sequence: submitted.sequence,
          chunks: submitted.chunks,
        },
      })
      .onConflictDoNothing();
  }

  /** A round starts or ends on it, or someone asked for it (`price_demands`). */
  private async isNeeded(boundaryMs: number): Promise<boolean> {
    const { rounds, priceDemands } = schema;
    if (this.market) {
      const [round] = await this.db
        .select({ idx: rounds.idx })
        .from(rounds)
        .where(
          and(
            eq(rounds.net, this.network),
            eq(rounds.version, this.market.version),
            or(eq(rounds.startMs, boundaryMs), eq(rounds.endMs, boundaryMs)),
          ),
        )
        .limit(1);
      if (round) return true;
    }
    const [demand] = await this.db
      .select({ at: priceDemands.boundaryMs })
      .from(priceDemands)
      .where(and(eq(priceDemands.net, this.network), eq(priceDemands.boundaryMs, boundaryMs)))
      .limit(1);
    return Boolean(demand);
  }
}
