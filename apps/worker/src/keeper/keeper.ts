import { type Asset, MARKET, PRICE_RULES, priceGateAbi, roundBookAbi, SUPRA_PAIRS } from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { type EvmSigner, MAX_TX_GAS, PRIORITY, type SendResult } from "@kakehiki/hedera";
import { and, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { bytesToHex, type Hex } from "viem";
import type { Market, Role } from "../market";
import type { ProofStore, Sighting } from "../prices/proof-store";

const S = 1000;
/** payRound batches stay under this, leaving the signer's 25% margin inside Hedera's 15M (D32). */
const PAY_GAS_TARGET = (MAX_TX_GAS * 100n) / 125n;
const RETRY_MS = 5_000;

/**
 * When a role acts. The House keeper acts at once; the archiver is its backup and waits, so the two rarely race
 * (a race costs one reverted transaction, never money: every call here is idempotent on chain).
 */
export interface KeeperPolicy {
  role: "house" | "archiver";
  /** Fill a live request this long after its consensus second (D37: the window is [t + 1 s, t + 3 s)). */
  fillAfterS: number;
  /** Record a needed boundary price this long after the boundary, if nobody has. */
  priceAfterMs: number;
  /** Submit an earlier observation over a later one recorded and not yet final (D36: final 30 s after). */
  replaceLater: boolean;
  expireAfterS: number;
  /** Finish rounds and pay positions (`payRound`). */
  pay: boolean;
}

export const HOUSE_POLICY: KeeperPolicy = {
  role: "house",
  fillAfterS: 0,
  priceAfterMs: 0,
  replaceLater: false,
  expireAfterS: MARKET.requestTtlS + 1,
  pay: true,
};

export const ARCHIVER_POLICY: KeeperPolicy = {
  role: "archiver",
  fillAfterS: 6,
  priceAfterMs: 15 * S,
  replaceLater: true,
  expireAfterS: MARKET.requestTtlS + 10,
  pay: false,
};

export interface KeeperHealth {
  lastTickAtMs: number;
  sent: number;
  refused: number;
  lastSent: { action: string; ref: string; hash: Hex; success: boolean; atMs: number } | null;
  lastError: { atMs: number; message: string } | null;
}

type Pending = typeof schema.requests.$inferSelect;

/**
 * Pushes the market forward on one network: records boundary prices where a round needs them (D21) or someone
 * asked (price demands), fills and expires live requests and sell-backs (D37), and finishes and pays rounds by
 * cursor with gas-sized batches that fall back to one position (D32). Reads what to do from the indexer's tables
 * and the proofs it holds; never sends the same thing twice while one is in flight.
 */
export class Keeper {
  readonly health: KeeperHealth = { lastTickAtMs: 0, sent: 0, refused: 0, lastSent: null, lastError: null };
  private readonly busy = new Set<string>();
  private readonly retryAt = new Map<string, number>();
  /** Rounds whose batches failed on gas: paid one position per transaction from then on (D32). */
  private readonly singleFile = new Set<number>();
  private ticking = false;

  constructor(
    private readonly db: Db,
    private readonly market: Market,
    private readonly role: Role,
    private readonly signer: EvmSigner,
    private readonly store: ProofStore,
    private readonly policy: KeeperPolicy,
  ) {}

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const now = Date.now();
      await Promise.all([
        this.requestsDue(now),
        this.pricesDue(now),
        this.policy.pay ? this.roundsDue(now) : null,
      ]);
      this.health.lastTickAtMs = now;
      this.health.lastError = null;
    } catch (error) {
      this.health.lastError = {
        atMs: Date.now(),
        message: error instanceof Error ? error.message : String(error),
      };
      console.error(`[keeper:${this.market.network}:${this.policy.role}]`, this.health.lastError.message);
    } finally {
      this.ticking = false;
    }
  }

  // ───────────────────────────── live requests ─────────────────────────────

  private async requestsDue(now: number): Promise<void> {
    const { requests } = schema;
    const pending = await this.db
      .select()
      .from(requests)
      .where(
        and(
          eq(requests.net, this.market.network),
          eq(requests.version, this.market.version),
          eq(requests.status, "pending"),
        ),
      );
    for (const request of pending) {
      const key = `${request.kind}:${request.id}`;
      if (now >= (request.createdS + this.policy.expireAfterS) * S) {
        this.launch(`expire:${key}`, (k) => this.expire(k, request));
      } else if (
        now >= (request.createdS + this.policy.fillAfterS) * S &&
        now < (request.createdS + MARKET.requestTtlS) * S
      ) {
        const sighting = this.fillSighting(request);
        if (sighting) this.launch(`fill:${key}`, (k) => this.fill(k, request, sighting));
      }
    }
  }

  /** The first observation in the request's window [t + 1 s, t + 3 s), so the choice is never the keeper's. */
  private fillSighting(request: Pending): Sighting | null {
    const t = request.createdS;
    return this.store.first(
      SUPRA_PAIRS[request.asset],
      (t + MARKET.fillFromS) * S,
      (t + MARKET.fillUntilS) * S,
    );
  }

  private async fill(key: string, request: Pending, sighting: Sighting): Promise<void> {
    const book = this.market.contracts.RoundBook.address;
    const result =
      request.kind === "entry"
        ? await this.signer.send(
            {
              address: book,
              abi: roundBookAbi,
              functionName: "fill",
              args: [BigInt(request.id), sighting.proofBytes],
            },
            PRIORITY.fill,
          )
        : await this.signer.send(
            {
              address: book,
              abi: roundBookAbi,
              functionName: "fillSellBack",
              args: [BigInt(request.id), sighting.proofBytes],
            },
            PRIORITY.fill,
          );
    await this.record(
      key,
      request.kind === "entry" ? "fill" : "fill_sell_back",
      `${request.kind}:${request.id}`,
      result,
      {
        observedMs: sighting.observation.timestampMs,
      },
    );
  }

  private async expire(key: string, request: Pending): Promise<void> {
    const book = this.market.contracts.RoundBook.address;
    const id = BigInt(request.id);
    const result =
      request.kind === "entry"
        ? await this.signer.send(
            { address: book, abi: roundBookAbi, functionName: "expire", args: [id] },
            PRIORITY.expire,
          )
        : await this.signer.send(
            { address: book, abi: roundBookAbi, functionName: "expireSellBack", args: [id] },
            PRIORITY.expire,
          );
    await this.record(
      key,
      request.kind === "entry" ? "expire" : "expire_sell_back",
      `${request.kind}:${request.id}`,
      result,
    );
  }

  // ───────────────────────────── boundary prices ─────────────────────────────

  /**
   * Boundaries a round needs (its opening and closing price, D21) or someone asked for, still open for
   * submission (until T + 9.5 min), without a price recorded yet; the archiver also replaces a later recorded
   * observation with an earlier one before it is final.
   */
  private async pricesDue(now: number): Promise<void> {
    const net = this.market.network;
    const version = this.market.version;
    const openFrom = now - PRICE_RULES.submitUntilS * S;
    const { rounds, boundaryPrices, priceDemands } = schema;

    const needed = new Map<string, { asset: Asset; boundaryMs: number }>();
    const need = (asset: Asset, boundaryMs: number) => {
      if (boundaryMs > now - this.policy.priceAfterMs || boundaryMs < openFrom) return;
      needed.set(`${asset}:${boundaryMs}`, { asset, boundaryMs });
    };
    const open = await this.db
      .select({ asset: rounds.asset, startMs: rounds.startMs, endMs: rounds.endMs })
      .from(rounds)
      .where(
        and(
          eq(rounds.net, net),
          eq(rounds.version, version),
          eq(rounds.status, "open"),
          lte(rounds.startMs, now),
          sql`${rounds.endMs} >= ${openFrom}`,
        ),
      );
    for (const round of open) {
      need(round.asset, round.startMs);
      need(round.asset, round.endMs);
    }
    const demands = await this.db
      .select({ boundaryMs: priceDemands.boundaryMs })
      .from(priceDemands)
      .where(
        and(
          eq(priceDemands.net, net),
          isNull(priceDemands.recordedAt),
          sql`${priceDemands.boundaryMs} >= ${openFrom}`,
        ),
      );
    for (const demand of demands)
      for (const asset of Object.keys(SUPRA_PAIRS) as Asset[]) need(asset, demand.boundaryMs);
    if (needed.size === 0) return;

    const boundaries = [...new Set([...needed.values()].map((n) => n.boundaryMs))];
    const recorded = await this.db
      .select()
      .from(boundaryPrices)
      .where(
        and(
          eq(boundaryPrices.net, net),
          eq(boundaryPrices.version, version),
          inArray(boundaryPrices.boundaryMs, boundaries),
        ),
      );
    const recordedAt = new Map(recorded.map((r) => [`${r.asset}:${r.boundaryMs}`, r]));

    // One transaction per distinct proof: one proof usually carries every pair's first observation.
    const byProof = new Map<Hex, { boundaryMs: number; assets: Asset[] }>();
    for (const { asset, boundaryMs } of needed.values()) {
      const sighting = await this.boundarySighting(asset, boundaryMs);
      if (!sighting) continue;
      const stored = recordedAt.get(`${asset}:${boundaryMs}`);
      if (stored) {
        const earlier = sighting.observation.timestampMs < stored.observedMs;
        const final = now >= stored.recordedAtMs + PRICE_RULES.finalAfterS * S;
        if (!this.policy.replaceLater || !earlier || final) continue;
      }
      const entry = byProof.get(sighting.proofBytes) ?? { boundaryMs, assets: [] };
      entry.assets.push(asset);
      byProof.set(sighting.proofBytes, entry);
    }
    for (const [proof, { boundaryMs, assets }] of byProof) {
      const ref = `${boundaryMs / S}:${assets.join(",")}`;
      this.launch(`price:${ref}:${proof.slice(-16)}`, (k) => this.recordPrice(k, boundaryMs, proof, ref));
    }
    if (demands.length > 0) await this.closeDemands(recorded.map((r) => r.boundaryMs));
  }

  /** The first observation in [T, T + 5 s]: from this process's own proofs, else from the archive (D39). */
  private async boundarySighting(asset: Asset, boundaryMs: number): Promise<Sighting | null> {
    const pair = SUPRA_PAIRS[asset];
    const own = this.store.first(pair, boundaryMs, boundaryMs + PRICE_RULES.windowMs + 1);
    const [archived] = await this.db
      .select()
      .from(schema.boundaryProofs)
      .where(
        and(
          eq(schema.boundaryProofs.net, this.market.network),
          eq(schema.boundaryProofs.boundaryMs, boundaryMs),
          eq(schema.boundaryProofs.asset, asset),
        ),
      );
    if (archived && (!own || archived.observedMs < own.observation.timestampMs)) {
      return {
        observation: {
          pair,
          price: archived.price,
          decimals: archived.decimals,
          timestampMs: archived.observedMs,
          round: 0n,
        },
        proofBytes: bytesToHex(archived.proof),
      };
    }
    return own;
  }

  private async recordPrice(key: string, boundaryMs: number, proof: Hex, ref: string): Promise<void> {
    const result = await this.signer.send(
      {
        address: this.market.contracts.PriceGate.address,
        abi: priceGateAbi,
        functionName: "recordPrice",
        args: [BigInt(boundaryMs / S), proof],
      },
      PRIORITY.price,
    );
    await this.record(key, "record_price", ref, result);
  }

  private async closeDemands(recordedBoundaries: number[]): Promise<void> {
    if (recordedBoundaries.length === 0) return;
    await this.db
      .update(schema.priceDemands)
      .set({ recordedAt: new Date() })
      .where(
        and(
          eq(schema.priceDemands.net, this.market.network),
          inArray(schema.priceDemands.boundaryMs, [...new Set(recordedBoundaries)]),
          isNull(schema.priceDemands.recordedAt),
        ),
      );
  }

  // ───────────────────────────── settle and pay ─────────────────────────────

  /** Rounds past their end with both prices final, or past the void deadline, and finished rounds not fully paid. */
  private async roundsDue(now: number): Promise<void> {
    const { rounds } = schema;
    const due = await this.db
      .select({ idx: rounds.idx, count: rounds.positionCount, status: rounds.status })
      .from(rounds)
      .where(
        and(
          eq(rounds.net, this.market.network),
          eq(rounds.version, this.market.version),
          eq(rounds.paidDone, false),
          lte(rounds.endMs, now - (PRICE_RULES.finalAfterS + 1) * S),
        ),
      );
    for (const round of due) {
      this.launch(`pay:${round.idx}`, (k) => this.payRound(k, round.idx, Math.max(round.count, 1)));
    }
  }

  /** Finishes the round if it can be and pays a batch sized by the relay's estimate (D32). */
  private async payRound(key: string, idx: number, positions: number): Promise<void> {
    const book = this.market.contracts.RoundBook.address;
    let budget = this.singleFile.has(idx) ? 1 : positions;
    for (;;) {
      const estimate = await this.signer.estimate({
        address: book,
        abi: roundBookAbi,
        functionName: "payRound",
        args: [idx, BigInt(budget)],
      });
      if ("error" in estimate) {
        // RoundNotOver: a price isn't final yet, or it is still missing before the void deadline.
        this.retryAt.set(key, Date.now() + RETRY_MS);
        if (estimate.error !== "RoundNotOver") this.health.refused++;
        return;
      }
      if (estimate.gas <= PAY_GAS_TARGET || budget === 1) break;
      budget = Math.ceil(budget / 2);
    }
    const result = await this.signer.send(
      { address: book, abi: roundBookAbi, functionName: "payRound", args: [idx, BigInt(budget)] },
      PRIORITY.pay,
    );
    if (result.kind === "mined" && !result.success) this.singleFile.add(idx);
    await this.record(key, "pay_round", `round:${idx}:${budget}`, result);
    // Give the indexer a moment to see the payments before the next batch.
    this.retryAt.set(key, Date.now() + 2_000);
  }

  // ───────────────────────────── plumbing ─────────────────────────────

  /** Runs `work` once at a time per key, and not before its retry time. */
  private launch(key: string, work: (key: string) => Promise<void>): void {
    if (this.busy.has(key) || (this.retryAt.get(key) ?? 0) > Date.now()) return;
    this.busy.add(key);
    work(key)
      .catch((error) => {
        this.retryAt.set(key, Date.now() + RETRY_MS);
        this.health.lastError = {
          atMs: Date.now(),
          message: `${key}: ${error instanceof Error ? error.message : error}`,
        };
        console.error(`[keeper:${this.market.network}:${this.policy.role}] ${key}:`, error);
      })
      .finally(() => this.busy.delete(key));
  }

  /** Writes what was sent and what it cost to `activity` (the House page's cost ledger). */
  private async record(
    key: string,
    action: string,
    ref: string,
    result: SendResult,
    detail: Record<string, unknown> = {},
  ): Promise<void> {
    if (result.kind === "refused") {
      this.health.refused++;
      // A refusal means someone already did it (NotPending, NothingRecorded) or it isn't time yet: try later.
      this.retryAt.set(key, Date.now() + RETRY_MS);
      if (!["NotPending", "NothingRecorded", "RoundNotOver", "RequestStillLive"].includes(result.error)) {
        console.warn(
          `[keeper:${this.market.network}:${this.policy.role}] ${action} ${ref} refused: ${result.error}`,
        );
      }
      return;
    }
    this.health.sent++;
    this.health.lastSent = { action, ref, hash: result.hash, success: result.success, atMs: Date.now() };
    console.log(
      `[keeper:${this.market.network}:${this.policy.role}] ${action} ${ref} ${result.success ? "ok" : "REVERTED"} · ` +
        `${result.gasUsed} gas · ${result.hash}`,
    );
    await this.db
      .insert(schema.activity)
      .values({
        net: this.market.network,
        clientRef: `${this.market.network}:${result.hash}`,
        account: this.role.accountId,
        actor: this.policy.role === "house" ? "house" : "keeper",
        surface: "worker",
        action,
        state: result.success ? "done" : "failed",
        txId: result.hash,
        token: "HBAR",
        amount: result.feeWeibars / 10n ** 10n,
        objectRef: ref,
        detail: {
          ...detail,
          role: this.policy.role,
          version: this.market.version,
          gasUsed: result.gasUsed.toString(),
          gasLimit: result.gasLimit.toString(),
        },
        failure: result.success ? null : "reverted",
      })
      .onConflictDoNothing();
  }
}
