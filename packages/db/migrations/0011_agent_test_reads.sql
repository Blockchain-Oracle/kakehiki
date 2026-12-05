CREATE TABLE "agent_test_reads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"owner" text NOT NULL,
	"draft" jsonb NOT NULL,
	"state" text NOT NULL,
	"result" jsonb,
	"error" text,
	"cost_usd" numeric(12, 6),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "agent_test_reads_state_idx" ON "agent_test_reads" USING btree ("net","state","created_at");