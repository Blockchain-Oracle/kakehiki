CREATE TYPE "public"."proposal_state" AS ENUM('waiting', 'executed', 'failed', 'expired', 'cancelled');--> statement-breakpoint
CREATE TABLE "treasuries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"account_id" text NOT NULL,
	"name" text NOT NULL,
	"owners" jsonb NOT NULL,
	"threshold" integer NOT NULL,
	"cancel_by" text NOT NULL,
	"created_by" text NOT NULL,
	"create_tx" text NOT NULL,
	"agent_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "treasury_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"treasury_id" uuid NOT NULL,
	"schedule_id" text NOT NULL,
	"move" jsonb NOT NULL,
	"memo" text DEFAULT '' NOT NULL,
	"proposed_by" text NOT NULL,
	"agent_id" uuid,
	"decision_seq" integer,
	"create_tx" text NOT NULL,
	"quote" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	"state" "proposal_state" DEFAULT 'waiting' NOT NULL,
	"signers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"executed_at" timestamp with time zone,
	"executed_ts" text,
	"result" text,
	"cancel_asked_by" text,
	"cancelled_by" text,
	"cancel_tx" text,
	"agent_logged" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "treasuries_account_idx" ON "treasuries" USING btree ("net","account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "treasury_proposals_schedule_idx" ON "treasury_proposals" USING btree ("net","schedule_id");--> statement-breakpoint
CREATE INDEX "treasury_proposals_treasury_idx" ON "treasury_proposals" USING btree ("treasury_id","state");