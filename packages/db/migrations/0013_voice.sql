CREATE TABLE "voice_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"session_id" text NOT NULL,
	"account" text,
	"who" text NOT NULL,
	"ip_hash" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"seconds" integer DEFAULT 0 NOT NULL,
	"end_reason" text
);
--> statement-breakpoint
CREATE TABLE "voice_turns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"account" text NOT NULL,
	"call_id" uuid,
	"role" text NOT NULL,
	"surface" text NOT NULL,
	"text" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "voice_calls_account_idx" ON "voice_calls" USING btree ("net","account","started_at");--> statement-breakpoint
CREATE INDEX "voice_calls_ip_idx" ON "voice_calls" USING btree ("ip_hash","started_at");--> statement-breakpoint
CREATE INDEX "voice_turns_account_idx" ON "voice_turns" USING btree ("net","account","created_at");