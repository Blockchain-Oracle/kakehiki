CREATE TYPE "public"."test_account_state" AS ENUM('requested', 'created', 'associated', 'funded', 'out', 'failed');--> statement-breakpoint
CREATE TYPE "public"."test_top_up_state" AS ENUM('requested', 'sent', 'out', 'failed');--> statement-breakpoint
CREATE TABLE "funder_status" (
	"net" "net" PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"tinybars" bigint NOT NULL,
	"usdc" bigint NOT NULL,
	"grants_left" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"public_key" text NOT NULL,
	"evm_address" text NOT NULL,
	"browser_id" text NOT NULL,
	"ip_hash" text NOT NULL,
	"judge_code" text,
	"state" "test_account_state" DEFAULT 'requested' NOT NULL,
	"account_id" text,
	"create_tx_id" text,
	"associate_tx_id" text,
	"fund_tx_id" text,
	"hbar_granted" bigint,
	"usdc_granted" bigint,
	"failure" text,
	"claimed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test_top_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"account_id" text NOT NULL,
	"state" "test_top_up_state" DEFAULT 'requested' NOT NULL,
	"tx_id" text,
	"hbar" bigint,
	"usdc" bigint,
	"failure" text,
	"claimed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "test_accounts_key_idx" ON "test_accounts" USING btree ("net","public_key");--> statement-breakpoint
CREATE INDEX "test_accounts_state_idx" ON "test_accounts" USING btree ("net","state");--> statement-breakpoint
CREATE INDEX "test_accounts_ip_idx" ON "test_accounts" USING btree ("ip_hash","created_at");--> statement-breakpoint
CREATE INDEX "test_accounts_account_idx" ON "test_accounts" USING btree ("net","account_id");--> statement-breakpoint
CREATE INDEX "test_top_ups_account_idx" ON "test_top_ups" USING btree ("net","account_id","created_at");--> statement-breakpoint
CREATE INDEX "test_top_ups_state_idx" ON "test_top_ups" USING btree ("net","state");