CREATE TYPE "public"."hcs_record_state" AS ENUM('queued', 'confirmed');--> statement-breakpoint
ALTER TYPE "public"."agent_kind" ADD VALUE 'house';--> statement-breakpoint
CREATE TABLE "hcs_records" (
	"net" "net" NOT NULL,
	"topic_id" text NOT NULL,
	"n" integer NOT NULL,
	"body" text NOT NULL,
	"hash" text NOT NULL,
	"prev" text,
	"transaction_id" text NOT NULL,
	"state" "hcs_record_state" NOT NULL,
	"sequence" integer,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hcs_records_net_topic_id_n_pk" PRIMARY KEY("net","topic_id","n")
);
--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "n" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "execution_hash" text;--> statement-breakpoint
CREATE INDEX "hcs_records_queued_idx" ON "hcs_records" USING btree ("net","state","topic_id","n");--> statement-breakpoint
CREATE UNIQUE INDEX "decisions_n_idx" ON "decisions" USING btree ("agent_id","n");