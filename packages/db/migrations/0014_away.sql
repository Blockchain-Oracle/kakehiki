CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"net" "net" NOT NULL,
	"account" text NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"hash" text NOT NULL,
	"drafts" integer DEFAULT 0 NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_sent" (
	"key" text PRIMARY KEY NOT NULL,
	"net" "net" NOT NULL,
	"account" text NOT NULL,
	"kind" text NOT NULL,
	"devices" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "push_subscriptions" ALTER COLUMN "kinds" SET DEFAULT '{asks,blocked,guardian,treasury,winnings,weekly}'::text[];--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "hide_amounts" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "tz" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "quiet" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "api_keys_hash_idx" ON "api_keys" USING btree ("hash");--> statement-breakpoint
CREATE INDEX "api_keys_account_idx" ON "api_keys" USING btree ("net","account");--> statement-breakpoint
CREATE INDEX "push_sent_account_idx" ON "push_sent" USING btree ("net","account","sent_at");
--> statement-breakpoint
UPDATE "push_subscriptions" SET "kinds" = '{asks,blocked,guardian,treasury,winnings,weekly}'::text[] WHERE "kinds" = '{asks,blocked}'::text[];
