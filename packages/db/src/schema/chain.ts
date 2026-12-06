import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { amount, scaledPrice, unixMs, updatedAt } from "./columns";
import {
  assetEnum,
  cadenceEnum,
  laneEnum,
  netEnum,
  positionStatusEnum,
  requestKindEnum,
  requestStatusEnum,
  roundStatusEnum,
  sideEnum,
} from "./enums";

/*
 * What the market contracts did, read by the worker's indexer from the mirror node. Every table carries the
 * deployment version (packages/core/src/deployments): ids restart with each deploy. Addresses are lower case.
 * Written only by the indexer, so every row can be rebuilt from Hedera.
 */

/** Every event of every market contract, decoded, exactly once (consensus timestamp + log index). */
export const contractEvents = pgTable(
  "contract_events",
  {
    net: netEnum().notNull(),
    version: text().notNull(),
    contract: text().notNull(),
    /** Hedera consensus timestamp, `seconds.nanoseconds`, as the mirror node writes it. */
    consensusTs: text("consensus_ts").notNull(),
    atMs: unixMs("at_ms").notNull(),
    logIndex: integer("log_index").notNull(),
    txHash: text("tx_hash").notNull(),
    block: bigint({ mode: "number" }).notNull(),
    name: text().notNull(),
    /** Decoded arguments; integers as decimal strings. */
    args: jsonb().$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.net, t.consensusTs, t.contract, t.logIndex] }),
    index("contract_events_name_idx").on(t.net, t.version, t.name, t.atMs),
    index("contract_events_tx_idx").on(t.net, t.txHash),
  ],
);

/** How far the indexer has read each contract's logs: the mirror node pages by (timestamp, index). */
export const indexerCursors = pgTable(
  "indexer_cursors",
  {
    net: netEnum().notNull(),
    source: text().notNull(),
    consensusTs: text("consensus_ts").notNull(),
    logIndex: integer("log_index").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.net, t.source] })],
);

/** A round once anything happened in it (RoundBook `_touch`): one on-chain index per version. */
export const rounds = pgTable(
  "rounds",
  {
    net: netEnum().notNull(),
    version: text().notNull(),
    idx: integer().notNull(),
    /** keccak256(asset, cadence, startTs), as `RoundBook.roundId`. */
    id: text().notNull(),
    asset: assetEnum().notNull(),
    cadence: cadenceEnum().notNull(),
    startMs: unixMs("start_ms").notNull(),
    endMs: unixMs("end_ms").notNull(),
    status: roundStatusEnum().notNull(),
    upWon: boolean("up_won"),
    /** Raw boundary prices at their own decimals (`boundary_prices` has the decimals and seconds). */
    startPrice: scaledPrice("start_price"),
    endPrice: scaledPrice("end_price"),
    winnersPaid: amount("winners_paid"),
    /** Cash in minus winners' payouts; negative when the house lost the round. */
    houseResult: scaledPrice("house_result"),
    refunds: amount("refunds"),
    positionCount: integer("position_count").default(0).notNull(),
    /** Every position handled (paid, refunded, claimable or lost): nothing left for `payRound`. */
    paidDone: boolean("paid_done").default(false).notNull(),
    openedTx: text("opened_tx").notNull(),
    finishedTx: text("finished_tx"),
    openedAtMs: unixMs("opened_at_ms").notNull(),
    finishedAtMs: unixMs("finished_at_ms"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.net, t.version, t.idx] }),
    uniqueIndex("rounds_id_idx").on(t.net, t.version, t.id),
    index("rounds_series_idx").on(t.net, t.asset, t.cadence, t.startMs),
    index("rounds_status_idx").on(t.net, t.version, t.status, t.endMs),
  ],
);

/** A call on a round: entered on the next lane, or a filled live request. */
export const positions = pgTable(
  "positions",
  {
    net: netEnum().notNull(),
    version: text().notNull(),
    id: bigint({ mode: "number" }).notNull(),
    roundIdx: integer("round_idx").notNull(),
    /** The live request it was filled from; null on the next lane. */
    requestId: bigint("request_id", { mode: "number" }),
    lane: laneEnum().notNull(),
    side: sideEnum().notNull(),
    owner: text().notNull(),
    /** The agent that made the call for its owner (`AgentPolicy`), if any. */
    agent: text(),
    stake: amount("stake").notNull(),
    payout: amount("payout").notNull(),
    /** Price per share paid, WAD. */
    price: scaledPrice("price").notNull(),
    status: positionStatusEnum().notNull(),
    paidAmount: amount("paid_amount"),
    /** The HTS response code of its payment (22 is success; anything else made it claimable). */
    payCode: integer("pay_code"),
    enteredTx: text("entered_tx").notNull(),
    paidTx: text("paid_tx"),
    enteredAtMs: unixMs("entered_at_ms").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.net, t.version, t.id] }),
    index("positions_round_idx").on(t.net, t.version, t.roundIdx),
    index("positions_owner_idx").on(t.net, t.owner, t.enteredAtMs),
    index("positions_agent_idx").on(t.agent, t.enteredAtMs),
  ],
);

/** Live-lane entry requests and sell-backs, from request to fill, refusal or expiry (D37). */
export const requests = pgTable(
  "requests",
  {
    net: netEnum().notNull(),
    version: text().notNull(),
    kind: requestKindEnum().notNull(),
    id: bigint({ mode: "number" }).notNull(),
    roundIdx: integer("round_idx").notNull(),
    asset: assetEnum().notNull(),
    /** Entry: the position the fill opened. Sell-back: the position being sold. */
    positionId: bigint("position_id", { mode: "number" }),
    owner: text().notNull(),
    agent: text(),
    side: sideEnum().notNull(),
    /** Entry only: the stake escrowed, the most per share (WAD) and the payout reserved for it. */
    stake: amount("stake"),
    maxPrice: scaledPrice("max_price"),
    reserved: amount("reserved"),
    /** Sell-back only: the least proceeds accepted. */
    minProceeds: amount("min_proceeds"),
    sigmaBps: integer("sigma_bps").notNull(),
    /** The House's spread (WAD) locked in when the request landed; its fill prices with it, widened for lag. */
    spread: scaledPrice("spread").notNull(),
    /** An entry's skew ceiling (WAD) locked in when it landed (contract v3); null for sell-backs and v2 entries. */
    skew: scaledPrice("skew"),
    /** The request's consensus second on chain (`createdAt`): its fill window is [t + 1 s, t + 3 s). */
    createdS: bigint("created_s", { mode: "number" }).notNull(),
    status: requestStatusEnum().notNull(),
    filler: text(),
    /** Fill price per share (WAD), whether filled or refused. */
    price: scaledPrice("price"),
    payout: amount("payout"),
    cost: amount("cost"),
    /** Stake returned by a partial fill. */
    refund: amount("refund"),
    proceeds: amount("proceeds"),
    observedMs: unixMs("observed_ms"),
    /** Not filled: 0 price above the limit, 1 oracle and Chainlink diverged, 2 proceeds under the minimum. */
    reason: smallint(),
    requestedTx: text("requested_tx").notNull(),
    closedTx: text("closed_tx"),
    requestedAtMs: unixMs("requested_at_ms").notNull(),
    closedAtMs: unixMs("closed_at_ms"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.net, t.version, t.kind, t.id] }),
    index("requests_status_idx").on(t.net, t.version, t.status, t.createdS),
    index("requests_owner_idx").on(t.net, t.owner, t.requestedAtMs),
  ],
);

/** The price `PriceGate` holds per pair per five-minute boundary (D36); replaced only by an earlier observation. */
export const boundaryPrices = pgTable(
  "boundary_prices",
  {
    net: netEnum().notNull(),
    version: text().notNull(),
    asset: assetEnum().notNull(),
    boundaryMs: unixMs("boundary_ms").notNull(),
    price: scaledPrice("price").notNull(),
    decimals: smallint().notNull(),
    observedMs: unixMs("observed_ms").notNull(),
    replaced: boolean().notNull(),
    /** False when Chainlink was over a day old, so the ±15% band was skipped (D43). */
    bandChecked: boolean("band_checked").notNull(),
    txHash: text("tx_hash").notNull(),
    recordedAtMs: unixMs("recorded_at_ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.net, t.version, t.asset, t.boundaryMs] })],
);

/** The vault's own views, read once a minute: NAV history for the breakers and the House page. */
export const vaultSnapshots = pgTable(
  "vault_snapshots",
  {
    net: netEnum().notNull(),
    version: text().notNull(),
    atMs: unixMs("at_ms").notNull(),
    cash: amount("cash").notNull(),
    reserved: amount("reserved").notNull(),
    owed: amount("owed").notNull(),
    escrowed: amount("escrowed").notNull(),
    atStake: scaledPrice("at_stake").notNull(),
    openRisk: amount("open_risk").notNull(),
    nav: amount("nav").notNull(),
    free: amount("free").notNull(),
    principal: amount("principal").notNull(),
    anchorNav: amount("anchor_nav").notNull(),
    perTrade: amount("per_trade").notNull(),
    perPosition: amount("per_position").notNull(),
    perSide: amount("per_side").notNull(),
    openRiskCap: amount("open_risk_cap").notNull(),
    minStake: amount("min_stake").notNull(),
    paused: boolean().notNull(),
    pausedAssets: jsonb("paused_assets").$type<string[]>().notNull(),
    /** The House's own stop on new risk (`HouseVault.houseHold`), apart from the guardian's pause. */
    houseHold: boolean("house_hold").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.net, t.version, t.atMs] })],
);
