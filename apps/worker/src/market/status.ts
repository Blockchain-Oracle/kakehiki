import {
  ASSETS,
  BREAKERS,
  bookKey,
  CADENCES,
  houseVaultAbi,
  liveAnchorNav,
  type MarketStatusData,
  type Network,
  PRICE_RULES,
  roundBookAbi,
  SUPRA_PAIRS,
} from "@kakehiki/core";
import { type Db, schema } from "@kakehiki/db";
import { type ChainlinkAnswer, deviationBps, publicClient, readChainlink } from "@kakehiki/hedera";
import { and, eq, gt, lte } from "drizzle-orm";
import type { Market } from "../market";
import type { ProofStore } from "../prices/proof-store";

const CHAINLINK_EVERY_MS = 30_000;
const VAULT_EVERY_MS = 15_000;
const SNAPSHOT_EVERY_MS = 60_000;
const BPS = 10_000n;
/** The longest round: a next round starts at most this far ahead. */
const MAX_CADENCE_MS = Math.max(...Object.values(CADENCES)) * 1000;

interface VaultView {
  cash: bigint;
  reserved: bigint;
  owed: bigint;
  escrowed: bigint;
  atStake: bigint;
  openRisk: bigint;
  nav: bigint;
  free: bigint;
  principal: bigint;
  anchorNav: bigint;
  anchorAt: bigint;
  limits: readonly [bigint, bigint, bigint, bigint, bigint];
  paused: boolean;
  assetPaused: boolean[];
  houseHold: boolean;
  sigmaBps: number[];
  /** The House's spread per asset (WAD). */
  spread: bigint[];
  /** The House's skew ceiling per asset (WAD). */
  skew: bigint[];
  /** The next lane's tie tilt per asset, then per cadence in `CADENCES` order (WAD). */
  tilt: bigint[][];
}

/**
 * The market's health for the app (one `market_status` row per network): the oracle's age per asset, Chainlink and
 * its distance from Supra (the quoting band, D49), the vault's limits and pause flags, the House's σ, spread and
 * hold, and every breaker (oracle older than 5 s, Supra more than 5% from a fresh Chainlink, NAV down 20% in 24 h,
 * NAV under 70% of principal). The breakers that act on chain do so in the vault; these are what the app shows and the House reads.
 */
export class MarketStatus {
  private chainlink = new Map<string, ChainlinkAnswer>();
  private chainlinkAt = 0;
  private vault: VaultView | null = null;
  private books: MarketStatusData["books"] = {};
  private vaultAt = 0;
  private snapshotAt = 0;
  lastError: { atMs: number; message: string } | null = null;

  constructor(
    private readonly db: Db,
    private readonly network: Network,
    private readonly market: Market | null,
    private readonly store: ProofStore,
  ) {}

  async tick(): Promise<void> {
    const now = Date.now();
    try {
      if (now - this.chainlinkAt > CHAINLINK_EVERY_MS) {
        const answers = await Promise.all(ASSETS.map((asset) => readChainlink(this.network, asset)));
        this.chainlink = new Map(answers.map((a) => [a.asset, a]));
        this.chainlinkAt = now;
      }
      if (this.market && now - this.vaultAt > VAULT_EVERY_MS) {
        this.vault = await this.readVault(this.market);
        this.vaultAt = now;
      }
      if (this.market) this.books = await this.readBooks(this.market, now);
      await this.write(now);
      if (this.market && this.vault && now - this.snapshotAt > SNAPSHOT_EVERY_MS) {
        await this.snapshot(this.market, this.vault, now);
        this.snapshotAt = now;
      }
      this.lastError = null;
    } catch (error) {
      this.lastError = { atMs: now, message: error instanceof Error ? error.message : String(error) };
      console.error(`[status:${this.network}]`, this.lastError.message);
    }
  }

  /**
   * The books of the rounds a ticket can enter now (each series' live and next round) that someone has touched: the
   * skew and the side room come from them, so the board prices exactly as the contract will.
   */
  private async readBooks(market: Market, now: number): Promise<MarketStatusData["books"]> {
    const rows = await this.db
      .select({
        idx: schema.rounds.idx,
        asset: schema.rounds.asset,
        cadence: schema.rounds.cadence,
        startMs: schema.rounds.startMs,
      })
      .from(schema.rounds)
      .where(
        and(
          eq(schema.rounds.net, this.network),
          eq(schema.rounds.version, market.version),
          gt(schema.rounds.endMs, now),
          lte(schema.rounds.startMs, now + MAX_CADENCE_MS),
        ),
      );
    if (rows.length === 0) return {};
    const client = publicClient(this.network);
    const reads = await Promise.all(
      rows.map((row) =>
        client.readContract({
          address: market.contracts.RoundBook.address,
          abi: roundBookAbi,
          functionName: "rounds",
          args: [row.idx],
        }),
      ),
    );
    return Object.fromEntries(
      rows.map((row, i) => {
        const r = reads[i] as (typeof reads)[number];
        return [
          bookKey(row.asset, row.cadence, row.startMs),
          {
            idx: row.idx,
            payUp: r.payUp.toString(),
            payDown: r.payDown.toString(),
            pendUp: r.pendUp.toString(),
            pendDown: r.pendDown.toString(),
            stakesIn: r.stakesIn.toString(),
            paidOut: r.paidOut.toString(),
            openStake: r.openStake.toString(),
            count: Number(r.count),
          },
        ];
      }),
    );
  }

  private async readVault(market: Market): Promise<VaultView> {
    const client = publicClient(this.network);
    const vault = { address: market.contracts.HouseVault.address, abi: houseVaultAbi } as const;
    const book = { address: market.contracts.RoundBook.address, abi: roundBookAbi } as const;
    const [
      cash,
      reserved,
      owed,
      escrowed,
      atStake,
      openRisk,
      nav,
      free,
      principal,
      anchorNav,
      anchorAt,
      limits,
      paused,
      houseHold,
    ] = await Promise.all([
      client.readContract({ ...vault, functionName: "cash" }),
      client.readContract({ ...vault, functionName: "reserved" }),
      client.readContract({ ...vault, functionName: "owed" }),
      client.readContract({ ...vault, functionName: "escrowed" }),
      client.readContract({ ...vault, functionName: "atStake" }),
      client.readContract({ ...vault, functionName: "openRisk" }),
      client.readContract({ ...vault, functionName: "nav" }),
      client.readContract({ ...vault, functionName: "free" }),
      client.readContract({ ...vault, functionName: "principal" }),
      client.readContract({ ...vault, functionName: "anchorNav" }),
      client.readContract({ ...vault, functionName: "anchorAt" }),
      client.readContract({ ...vault, functionName: "limits" }),
      client.readContract({ ...vault, functionName: "paused" }),
      client.readContract({ ...vault, functionName: "houseHold" }),
    ]);
    const assetPaused = await Promise.all(
      ASSETS.map((_, i) => client.readContract({ ...vault, functionName: "assetPaused", args: [i] })),
    );
    const [sigmaBps, spread, skew, tilt] = await Promise.all([
      Promise.all(
        ASSETS.map((_, i) => client.readContract({ ...book, functionName: "sigmaBps", args: [i] })),
      ),
      Promise.all(
        ASSETS.map((_, i) => client.readContract({ ...book, functionName: "houseSpread", args: [i] })),
      ),
      Promise.all(
        ASSETS.map((_, i) => client.readContract({ ...book, functionName: "houseSkew", args: [i] })),
      ),
      Promise.all(
        ASSETS.map((_, i) =>
          Promise.all(
            Object.values(CADENCES).map((cadence) =>
              client.readContract({ ...book, functionName: "tilt", args: [i, cadence] }),
            ),
          ),
        ),
      ),
    ]);
    return {
      cash,
      reserved,
      owed,
      escrowed,
      atStake,
      openRisk,
      nav,
      free,
      principal,
      anchorNav,
      anchorAt,
      limits,
      paused,
      assetPaused,
      houseHold,
      sigmaBps: sigmaBps.map(Number),
      spread,
      skew,
      tilt,
    };
  }

  private async write(now: number): Promise<void> {
    const assets = Object.fromEntries(
      ASSETS.map((asset, i) => {
        const latest = this.store.latest(SUPRA_PAIRS[asset]);
        const ageMs = latest ? now - latest.observation.timestampMs : null;
        const cl = this.chainlink.get(asset);
        const clAgeS = cl ? Math.floor(now / 1000) - cl.updatedAt : null;
        const clFresh = clAgeS !== null && clAgeS <= PRICE_RULES.quoteBandMaxAgeS;
        const deviation =
          latest && cl
            ? deviationBps(latest.observation.price, latest.observation.decimals, cl.answer, cl.decimals)
            : null;
        return [
          asset,
          {
            supra: latest
              ? {
                  price: latest.observation.price.toString(),
                  decimals: latest.observation.decimals,
                  observedMs: latest.observation.timestampMs,
                  ageMs,
                }
              : null,
            chainlink: cl
              ? { answer: cl.answer.toString(), decimals: cl.decimals, updatedAt: cl.updatedAt, ageS: clAgeS }
              : null,
            deviationBps: deviation,
            sigmaBps: this.vault?.sigmaBps[i] ?? null,
            spread: this.vault?.spread[i]?.toString() ?? null,
            skew: this.vault?.skew[i]?.toString() ?? null,
            tilt: Object.fromEntries(
              Object.values(CADENCES).map((cadence, c) => [
                cadence,
                this.vault?.tilt[i]?.[c]?.toString() ?? null,
              ]),
            ),
            paused: this.vault?.assetPaused[i] ?? false,
            breakers: {
              oracleStale: ageMs === null || ageMs > BREAKERS.oracleMaxAgeS * 1000,
              chainlinkDiverged: clFresh && deviation !== null && deviation > PRICE_RULES.quoteBandBps,
            },
          },
        ];
      }),
    );
    const v = this.vault;
    const vault = v
      ? {
          cash: v.cash.toString(),
          reserved: v.reserved.toString(),
          owed: v.owed.toString(),
          escrowed: v.escrowed.toString(),
          atStake: v.atStake.toString(),
          openRisk: v.openRisk.toString(),
          nav: v.nav.toString(),
          free: v.free.toString(),
          principal: v.principal.toString(),
          limits: {
            perTrade: v.limits[0].toString(),
            perPosition: v.limits[1].toString(),
            perSide: v.limits[2].toString(),
            openRiskCap: v.limits[3].toString(),
            minStake: v.limits[4].toString(),
          },
          paused: v.paused,
          houseHold: v.houseHold,
          breakers: {
            drawdown24h: (() => {
              const anchor = liveAnchorNav(v.nav, v.anchorNav, v.anchorAt, Math.floor(Date.now() / 1000));
              return anchor > 0n && v.nav < (anchor * (BPS - BigInt(BREAKERS.drawdown24hBps))) / BPS;
            })(),
            underPrincipalFloor:
              v.principal > 0n && v.nav < (v.principal * BigInt(BREAKERS.floorOfPrincipalBps)) / BPS,
            /** No money yet: every entry is refused with HouseAtLimit or BelowMin until the vault is seeded. */
            unseeded: v.principal === 0n,
          },
          // The day's anchor rolls a day after it was set: when the 24-hour breaker lifts.
          anchorAtMs: Number(v.anchorAt) * 1000,
          readAtMs: this.vaultAt,
        }
      : null;
    const data = {
      assets: assets as MarketStatusData["assets"],
      vault,
      books: this.books,
      contracts: this.market?.contracts ?? null,
    } satisfies MarketStatusData;
    await this.db
      .insert(schema.marketStatus)
      .values({ net: this.network, version: this.market?.version ?? null, data })
      .onConflictDoUpdate({
        target: schema.marketStatus.net,
        set: { version: this.market?.version ?? null, data },
      });
  }

  private async snapshot(market: Market, v: VaultView, now: number): Promise<void> {
    await this.db
      .insert(schema.vaultSnapshots)
      .values({
        net: this.network,
        version: market.version,
        atMs: now,
        cash: v.cash,
        reserved: v.reserved,
        owed: v.owed,
        escrowed: v.escrowed,
        atStake: v.atStake,
        openRisk: v.openRisk,
        nav: v.nav,
        free: v.free,
        principal: v.principal,
        anchorNav: v.anchorNav,
        perTrade: v.limits[0],
        perPosition: v.limits[1],
        perSide: v.limits[2],
        openRiskCap: v.limits[3],
        minStake: v.limits[4],
        paused: v.paused,
        pausedAssets: ASSETS.filter((_, i) => v.assetPaused[i]),
        houseHold: v.houseHold,
      })
      .onConflictDoNothing();
  }
}
