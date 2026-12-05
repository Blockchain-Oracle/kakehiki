CREATE TYPE "public"."ask_state" AS ENUM('waiting', 'approved', 'declined', 'expired', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."memory_kind" AS ENUM('knows', 'saw', 'learned');--> statement-breakpoint
CREATE TABLE "agent_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"agent_id" uuid NOT NULL,
	"decision_id" uuid NOT NULL,
	"action" jsonb NOT NULL,
	"summary" text NOT NULL,
	"state" "ask_state" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_on" text,
	"result_decision_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_memory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid NOT NULL,
	"kind" "memory_kind" NOT NULL,
	"text" text NOT NULL,
	"source" text NOT NULL,
	"decision_id" uuid,
	"disputed" boolean DEFAULT false NOT NULL,
	"forgotten_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "model_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"agent_id" uuid NOT NULL,
	"decision_id" uuid,
	"purpose" text NOT NULL,
	"model" text NOT NULL,
	"effort" text,
	"input_tokens" integer NOT NULL,
	"cached_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cost_usd" numeric(12, 6) NOT NULL,
	"ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "news_items" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"title" text NOT NULL,
	"link" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"assets" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"account" text NOT NULL,
	"endpoint" text NOT NULL,
	"keys" jsonb NOT NULL,
	"kinds" text[] DEFAULT '{asks,blocked}'::text[] NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "thinking_payments" (
	"agent_id" uuid NOT NULL,
	"day" text NOT NULL,
	"usd" numeric(12, 6) NOT NULL,
	"tinybars" numeric(30, 0) NOT NULL,
	"transaction_id" text,
	"state" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "owner_evm" text;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "chance" double precision;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "round_key" text;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "position_id" text;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "grade" jsonb;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "thinking_usd" numeric(12, 6);--> statement-breakpoint
ALTER TABLE "agent_asks" ADD CONSTRAINT "agent_asks_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_memory" ADD CONSTRAINT "agent_memory_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_calls" ADD CONSTRAINT "model_calls_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thinking_payments" ADD CONSTRAINT "thinking_payments_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_asks_agent_idx" ON "agent_asks" USING btree ("agent_id","state","created_at");--> statement-breakpoint
CREATE INDEX "agent_memory_agent_idx" ON "agent_memory" USING btree ("agent_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "model_calls_agent_day_idx" ON "model_calls" USING btree ("agent_id","created_at");--> statement-breakpoint
CREATE INDEX "model_calls_day_idx" ON "model_calls" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "news_items_published_idx" ON "news_items" USING btree ("published_at");--> statement-breakpoint
CREATE UNIQUE INDEX "push_endpoint_idx" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_account_idx" ON "push_subscriptions" USING btree ("net","account");--> statement-breakpoint
CREATE UNIQUE INDEX "thinking_payments_day_idx" ON "thinking_payments" USING btree ("agent_id","day");