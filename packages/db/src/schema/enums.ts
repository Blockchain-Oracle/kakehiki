import { ASSETS, CADENCES, NETWORKS } from "@kakehiki/core";
import { pgEnum } from "drizzle-orm/pg-core";

/** Every table carries the network: testnet and mainnet are two worlds in one database (PLAN §2). */
export const netEnum = pgEnum("net", NETWORKS);
export const assetEnum = pgEnum("asset", ASSETS);
export const cadenceEnum = pgEnum("cadence", Object.keys(CADENCES) as [keyof typeof CADENCES]);
export const sideEnum = pgEnum("side", ["up", "down"]);
export const laneEnum = pgEnum("lane", ["next", "live"]);

/** Round and position states: product-fidelity/01-product.md §3. */
export const roundStateEnum = pgEnum("round_state", [
  "next",
  "live",
  "closing",
  "ended",
  "settled",
  "voided",
]);
export const positionStateEnum = pgEnum("position_state", [
  "requested",
  "open",
  "live",
  "won_paid",
  "won_to_collect",
  "lost",
  "refunded",
  "not_filled",
  "sold_back",
]);

export const accountKindEnum = pgEnum("account_kind", ["test", "native", "evm"]);

export const agentKindEnum = pgEnum("agent_kind", [
  "news_trader",
  "smart_dca",
  "order_manager",
  "liquidation_guardian",
  "treasury",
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
