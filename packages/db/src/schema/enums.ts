import { ASSETS, CADENCES, NETWORKS } from "@kakehiki/core";
import { pgEnum } from "drizzle-orm/pg-core";

/** Every table carries the network: testnet and mainnet are two worlds in one database (PLAN §2). */
export const netEnum = pgEnum("net", NETWORKS);
export const assetEnum = pgEnum("asset", ASSETS);
export const cadenceEnum = pgEnum("cadence", Object.keys(CADENCES) as [keyof typeof CADENCES]);
export const sideEnum = pgEnum("side", ["up", "down"]);
export const laneEnum = pgEnum("lane", ["next", "live"]);

/** On-chain states (RoundBook): a round is open until settled or voided; a position is open until handled. */
export const roundStatusEnum = pgEnum("round_status", ["open", "settled", "voided"]);
/** `lost` is the one state not on chain: an open position on the losing side of a settled round. */
export const positionStatusEnum = pgEnum("position_status", [
  "open",
  "paid",
  "claimable",
  "refunded",
  "sold",
  "lost",
]);
export const requestKindEnum = pgEnum("request_kind", ["entry", "sell"]);
export const requestStatusEnum = pgEnum("request_status", ["pending", "filled", "not_filled", "expired"]);

export const accountKindEnum = pgEnum("account_kind", ["test", "native", "evm"]);

export const agentKindEnum = pgEnum("agent_kind", [
  "news_trader",
  "smart_dca",
  "order_manager",
  "liquidation_guardian",
  "treasury",
  /** The House: the market's counterparty, run by us, an agent like the rest (A9). */
  "house",
]);
export const autonomyEnum = pgEnum("autonomy", ["watch", "ask", "auto"]);
export const agentStateEnum = pgEnum("agent_state", [
  "draft",
  "publishing",
  "active",
  "paused",
  "stopped",
  "deleted",
]);
export const decisionOutcomeEnum = pgEnum("decision_outcome", [
  "act",
  "hold",
  "blocked",
  "asked",
  "approved",
  "declined",
  "expired",
]);

/** The one money state machine every consequential action goes through (flows/00-shared-money-flow.md). */
export const flowStateEnum = pgEnum("flow_state", [
  "requested",
  "sending",
  "accepted",
  "done",
  "waiting",
  "partial",
  "failed",
  "unknown",
  "expired",
  "rejected",
  "cancelled",
]);
export const actorEnum = pgEnum("actor", ["person", "test_account", "agent", "house", "keeper"]);
export const surfaceEnum = pgEnum("surface", ["web", "voice", "push", "api", "mcp", "worker"]);

/** An HCS record's way out: written before it is sent, sent under one transaction id, confirmed with its sequence. */
export const hcsRecordStateEnum = pgEnum("hcs_record_state", ["queued", "confirmed"]);
