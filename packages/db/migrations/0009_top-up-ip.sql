ALTER TABLE "test_top_ups" ADD COLUMN "ip_hash" text;--> statement-breakpoint
CREATE INDEX "test_top_ups_ip_idx" ON "test_top_ups" USING btree ("net","ip_hash","created_at");