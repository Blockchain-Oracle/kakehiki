ALTER TABLE "requests" ADD COLUMN "spread" numeric NOT NULL;--> statement-breakpoint
ALTER TABLE "vault_snapshots" ADD COLUMN "house_hold" boolean DEFAULT false NOT NULL;