CREATE TYPE "public"."position_status" AS ENUM('open', 'paid', 'claimable', 'refunded', 'sold', 'lost');--> statement-breakpoint
CREATE TYPE "public"."request_kind" AS ENUM('entry', 'sell');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('pending', 'filled', 'not_filled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."round_status" AS ENUM('open', 'settled', 'voided');--> statement-breakpoint
CREATE TABLE "boundary_prices" (
	"net" "net" NOT NULL,
	"version" text NOT NULL,
	"asset" "asset" NOT NULL,
	"boundary_ms" bigint NOT NULL,
	"price" numeric NOT NULL,
	"decimals" smallint NOT NULL,
	"observed_ms" bigint NOT NULL,
	"replaced" boolean NOT NULL,
	"band_checked" boolean NOT NULL,
	"tx_hash" text NOT NULL,
	"recorded_at_ms" bigint NOT NULL,
	CONSTRAINT "boundary_prices_net_version_asset_boundary_ms_pk" PRIMARY KEY("net","version","asset","boundary_ms")
);
--> statement-breakpoint
CREATE TABLE "contract_events" (
	"net" "net" NOT NULL,
	"version" text NOT NULL,
	"contract" text NOT NULL,
	"consensus_ts" text NOT NULL,
	"at_ms" bigint NOT NULL,
	"log_index" integer NOT NULL,
	"tx_hash" text NOT NULL,
	"block" bigint NOT NULL,
	"name" text NOT NULL,
	"args" jsonb NOT NULL,
	CONSTRAINT "contract_events_net_consensus_ts_contract_log_index_pk" PRIMARY KEY("net","consensus_ts","contract","log_index")
);
--> statement-breakpoint
CREATE TABLE "indexer_cursors" (
	"net" "net" NOT NULL,
	"source" text NOT NULL,
	"consensus_ts" text NOT NULL,
	"log_index" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "indexer_cursors_net_source_pk" PRIMARY KEY("net","source")
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"net" "net" NOT NULL,
	"version" text NOT NULL,
	"id" bigint NOT NULL,
	"round_idx" integer NOT NULL,
	"request_id" bigint,
	"lane" "lane" NOT NULL,
	"side" "side" NOT NULL,
	"owner" text NOT NULL,
	"agent" text,
	"stake" bigint NOT NULL,
	"payout" bigint NOT NULL,
	"price" numeric NOT NULL,
	"status" "position_status" NOT NULL,
	"paid_amount" bigint,
	"pay_code" integer,
	"entered_tx" text NOT NULL,
	"paid_tx" text,
	"entered_at_ms" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "positions_net_version_id_pk" PRIMARY KEY("net","version","id")
);
--> statement-breakpoint
CREATE TABLE "requests" (
	"net" "net" NOT NULL,
	"version" text NOT NULL,
	"kind" "request_kind" NOT NULL,
	"id" bigint NOT NULL,
	"round_idx" integer NOT NULL,
	"asset" "asset" NOT NULL,
	"position_id" bigint,
	"owner" text NOT NULL,
	"agent" text,
	"side" "side" NOT NULL,
	"stake" bigint,
	"max_price" numeric,
	"reserved" bigint,
	"min_proceeds" bigint,
	"sigma_bps" integer NOT NULL,
	"created_s" bigint NOT NULL,
	"status" "request_status" NOT NULL,
	"filler" text,
	"price" numeric,
	"payout" bigint,
	"cost" bigint,
	"refund" bigint,
	"proceeds" bigint,
	"observed_ms" bigint,
	"reason" smallint,
	"requested_tx" text NOT NULL,
	"closed_tx" text,
	"requested_at_ms" bigint NOT NULL,
	"closed_at_ms" bigint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requests_net_version_kind_id_pk" PRIMARY KEY("net","version","kind","id")
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"net" "net" NOT NULL,
	"version" text NOT NULL,
	"idx" integer NOT NULL,
	"id" text NOT NULL,
	"asset" "asset" NOT NULL,
	"cadence" "cadence" NOT NULL,
	"start_ms" bigint NOT NULL,
	"end_ms" bigint NOT NULL,
	"status" "round_status" NOT NULL,
	"up_won" boolean,
	"start_price" numeric,
	"end_price" numeric,
	"winners_paid" bigint,
	"house_result" numeric,
	"refunds" bigint,
	"position_count" integer DEFAULT 0 NOT NULL,
	"paid_done" boolean DEFAULT false NOT NULL,
	"opened_tx" text NOT NULL,
	"finished_tx" text,
	"opened_at_ms" bigint NOT NULL,
	"finished_at_ms" bigint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rounds_net_version_idx_pk" PRIMARY KEY("net","version","idx")
);
--> statement-breakpoint
CREATE TABLE "vault_snapshots" (
	"net" "net" NOT NULL,
	"version" text NOT NULL,
	"at_ms" bigint NOT NULL,
	"cash" bigint NOT NULL,
	"reserved" bigint NOT NULL,
	"owed" bigint NOT NULL,
	"escrowed" bigint NOT NULL,
	"at_stake" numeric NOT NULL,
	"open_risk" bigint NOT NULL,
	"nav" bigint NOT NULL,
	"free" bigint NOT NULL,
	"principal" bigint NOT NULL,
	"anchor_nav" bigint NOT NULL,
	"per_trade" bigint NOT NULL,
	"per_position" bigint NOT NULL,
	"per_side" bigint NOT NULL,
	"open_risk_cap" bigint NOT NULL,
	"min_stake" bigint NOT NULL,
	"paused" boolean NOT NULL,
	"paused_assets" jsonb NOT NULL,
	CONSTRAINT "vault_snapshots_net_version_at_ms_pk" PRIMARY KEY("net","version","at_ms")
);
--> statement-breakpoint
CREATE TABLE "boundary_proofs" (
	"net" "net" NOT NULL,
	"boundary_ms" bigint NOT NULL,
	"asset" "asset" NOT NULL,
	"observed_ms" bigint NOT NULL,
	"price" numeric NOT NULL,
	"decimals" smallint NOT NULL,
	"proof" "bytea" NOT NULL,
	"proof_hash" text NOT NULL,
	"hcs_topic_id" text,
	"hcs_sequence" bigint,
	"hcs_mode" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "boundary_proofs_net_boundary_ms_asset_pk" PRIMARY KEY("net","boundary_ms","asset")
);
--> statement-breakpoint
CREATE TABLE "market_status" (
	"net" "net" PRIMARY KEY NOT NULL,
	"version" text,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_demands" (
	"net" "net" NOT NULL,
	"boundary_ms" bigint NOT NULL,
	"requested_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_at" timestamp with time zone,
	CONSTRAINT "price_demands_net_boundary_ms_pk" PRIMARY KEY("net","boundary_ms")
);
--> statement-breakpoint
CREATE TABLE "sweep_schedules" (
	"net" "net" NOT NULL,
	"version" text NOT NULL,
	"hour" integer NOT NULL,
	"attempt" integer NOT NULL,
	"schedule_id" text NOT NULL,
	"runs_at_ms" bigint NOT NULL,
	"created_tx" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sweep_schedules_net_version_hour_attempt_pk" PRIMARY KEY("net","version","hour","attempt")
);
--> statement-breakpoint
CREATE INDEX "contract_events_name_idx" ON "contract_events" USING btree ("net","version","name","at_ms");--> statement-breakpoint
CREATE INDEX "contract_events_tx_idx" ON "contract_events" USING btree ("net","tx_hash");--> statement-breakpoint
CREATE INDEX "positions_round_idx" ON "positions" USING btree ("net","version","round_idx");--> statement-breakpoint
CREATE INDEX "positions_owner_idx" ON "positions" USING btree ("net","owner","entered_at_ms");--> statement-breakpoint
CREATE INDEX "positions_agent_idx" ON "positions" USING btree ("agent","entered_at_ms");--> statement-breakpoint
CREATE INDEX "requests_status_idx" ON "requests" USING btree ("net","version","status","created_s");--> statement-breakpoint
CREATE INDEX "requests_owner_idx" ON "requests" USING btree ("net","owner","requested_at_ms");--> statement-breakpoint
CREATE UNIQUE INDEX "rounds_id_idx" ON "rounds" USING btree ("net","version","id");--> statement-breakpoint
CREATE INDEX "rounds_series_idx" ON "rounds" USING btree ("net","asset","cadence","start_ms");--> statement-breakpoint
CREATE INDEX "rounds_status_idx" ON "rounds" USING btree ("net","version","status","end_ms");