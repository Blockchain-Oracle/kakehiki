CREATE TYPE "public"."account_kind" AS ENUM('test', 'native', 'evm');--> statement-breakpoint
CREATE TYPE "public"."actor" AS ENUM('person', 'test_account', 'agent', 'house', 'keeper');--> statement-breakpoint
CREATE TYPE "public"."agent_kind" AS ENUM('news_trader', 'smart_dca', 'order_manager', 'liquidation_guardian', 'treasury');--> statement-breakpoint
CREATE TYPE "public"."agent_state" AS ENUM('draft', 'publishing', 'active', 'paused', 'stopped', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."asset" AS ENUM('BTC', 'ETH', 'HBAR');--> statement-breakpoint
CREATE TYPE "public"."autonomy" AS ENUM('watch', 'ask', 'auto');--> statement-breakpoint
CREATE TYPE "public"."cadence" AS ENUM('5m', '15m');--> statement-breakpoint
CREATE TYPE "public"."decision_outcome" AS ENUM('act', 'hold', 'blocked', 'asked', 'approved', 'declined', 'expired');--> statement-breakpoint
CREATE TYPE "public"."flow_state" AS ENUM('requested', 'sending', 'accepted', 'done', 'waiting', 'partial', 'failed', 'unknown', 'expired', 'rejected', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."lane" AS ENUM('next', 'live');--> statement-breakpoint
CREATE TYPE "public"."net" AS ENUM('testnet', 'mainnet');--> statement-breakpoint
CREATE TYPE "public"."position_state" AS ENUM('requested', 'open', 'live', 'won_paid', 'won_to_collect', 'lost', 'refunded', 'not_filled', 'sold_back');--> statement-breakpoint
CREATE TYPE "public"."round_state" AS ENUM('next', 'live', 'closing', 'ended', 'settled', 'voided');--> statement-breakpoint
CREATE TYPE "public"."side" AS ENUM('up', 'down');--> statement-breakpoint
CREATE TYPE "public"."surface" AS ENUM('web', 'voice', 'push', 'api', 'mcp', 'worker');--> statement-breakpoint
CREATE TABLE "activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"client_ref" text NOT NULL,
	"account" text NOT NULL,
	"actor" "actor" NOT NULL,
	"agent_id" uuid,
	"surface" "surface" NOT NULL,
	"action" text NOT NULL,
	"state" "flow_state" NOT NULL,
	"tx_id" text,
	"token" text,
	"amount" bigint,
	"object_ref" text,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"failure" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "indexer_cursors" (
	"net" "net" NOT NULL,
	"source" text NOT NULL,
	"last_timestamp_ms" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "indexer_cursors_net_source_pk" PRIMARY KEY("net","source")
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"net" "net" NOT NULL,
	"account_id" text NOT NULL,
	"evm_address" text,
	"kind" "account_kind" NOT NULL,
	"funded_at" timestamp with time zone,
	"funding_tx_id" text,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_net_account_id_pk" PRIMARY KEY("net","account_id")
);
--> statement-breakpoint
CREATE TABLE "agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"owner_account" text NOT NULL,
	"kind" "agent_kind" NOT NULL,
	"name" text NOT NULL,
	"autonomy" "autonomy" NOT NULL,
	"state" "agent_state" NOT NULL,
	"is_house" boolean DEFAULT false NOT NULL,
	"copied_from" uuid,
	"account_id" text,
	"evm_address" text,
	"key_ciphertext" "bytea",
	"key_nonce" "bytea",
	"decision_topic_id" text,
	"profile_topic_id" text,
	"picture_topic_id" text,
	"uaid" text,
	"erc8004_id" text,
	"limits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"publish_step" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"net" "net" NOT NULL,
	"outcome" "decision_outcome" NOT NULL,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"inputs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"checks" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"model" text,
	"memory_hash" text,
	"prev_hash" text,
	"record_hash" text NOT NULL,
	"decision_seq" integer,
	"execution_seq" integer,
	"execution_state" "flow_state",
	"execution_tx_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "boundary_proofs" (
	"net" "net" NOT NULL,
	"boundary_ms" bigint NOT NULL,
	"proof" text NOT NULL,
	"observations" jsonb NOT NULL,
	"hcs_topic_id" text,
	"hcs_sequence" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "boundary_proofs_net_boundary_ms_pk" PRIMARY KEY("net","boundary_ms")
);
--> statement-breakpoint
CREATE TABLE "candles" (
	"asset" "asset" NOT NULL,
	"minute_ms" bigint NOT NULL,
	"open" text NOT NULL,
	"high" text NOT NULL,
	"low" text NOT NULL,
	"close" text NOT NULL,
	CONSTRAINT "candles_asset_minute_ms_pk" PRIMARY KEY("asset","minute_ms")
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"net" "net" NOT NULL,
	"id" text NOT NULL,
	"round_id" text NOT NULL,
	"lane" "lane" NOT NULL,
	"side" "side" NOT NULL,
	"owner_account" text NOT NULL,
	"agent_id" text,
	"stake" bigint NOT NULL,
	"payout" bigint,
	"price_bps" integer,
	"state" "position_state" NOT NULL,
	"request_tx_id" text,
	"fill_tx_id" text,
	"settle_tx_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positions_net_id_pk" PRIMARY KEY("net","id")
);
--> statement-breakpoint
CREATE TABLE "prices" (
	"net" "net" NOT NULL,
	"asset" "asset" NOT NULL,
	"observed_ms" bigint NOT NULL,
	"price" numeric NOT NULL,
	"decimals" smallint NOT NULL,
	"round" bigint NOT NULL,
	"received_ms" bigint NOT NULL,
	CONSTRAINT "prices_net_asset_observed_ms_pk" PRIMARY KEY("net","asset","observed_ms")
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"net" "net" NOT NULL,
	"id" text NOT NULL,
	"asset" "asset" NOT NULL,
	"cadence" "cadence" NOT NULL,
	"start_ms" bigint NOT NULL,
	"end_ms" bigint NOT NULL,
	"state" "round_state" NOT NULL,
	"start_price" numeric,
	"start_price_ms" bigint,
	"end_price" numeric,
	"end_price_ms" bigint,
	"price_decimals" smallint,
	"result" text,
	"settle_tx_id" text,
	"void_tx_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rounds_net_id_pk" PRIMARY KEY("net","id")
);
--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "activity_client_ref_idx" ON "activity" USING btree ("client_ref");--> statement-breakpoint
CREATE INDEX "activity_account_idx" ON "activity" USING btree ("net","account","created_at");--> statement-breakpoint
CREATE INDEX "activity_state_idx" ON "activity" USING btree ("state");--> statement-breakpoint
CREATE INDEX "activity_tx_idx" ON "activity" USING btree ("net","tx_id");--> statement-breakpoint
CREATE INDEX "accounts_evm_idx" ON "accounts" USING btree ("net","evm_address");--> statement-breakpoint
CREATE INDEX "agents_owner_idx" ON "agents" USING btree ("net","owner_account");--> statement-breakpoint
CREATE INDEX "agents_board_idx" ON "agents" USING btree ("net","kind","state");--> statement-breakpoint
CREATE UNIQUE INDEX "agents_account_idx" ON "agents" USING btree ("net","account_id");--> statement-breakpoint
CREATE INDEX "decisions_agent_idx" ON "decisions" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "decisions_hash_idx" ON "decisions" USING btree ("record_hash");--> statement-breakpoint
CREATE INDEX "positions_round_idx" ON "positions" USING btree ("net","round_id");--> statement-breakpoint
CREATE INDEX "positions_owner_idx" ON "positions" USING btree ("net","owner_account","created_at");--> statement-breakpoint
CREATE INDEX "positions_agent_idx" ON "positions" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "positions_request_tx_idx" ON "positions" USING btree ("net","request_tx_id");--> statement-breakpoint
CREATE INDEX "rounds_series_idx" ON "rounds" USING btree ("net","asset","cadence","start_ms");--> statement-breakpoint
CREATE INDEX "rounds_state_idx" ON "rounds" USING btree ("net","state");