ALTER TABLE "decisions" ADD COLUMN "sent_txs" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
-- One-time repair: the House's testnet decision 3 (a pool trade, 5 Dec 00:50:07 UTC) was interrupted by a redeploy
-- after its two transactions landed and before its execution record, and it predates this column. Its hashes, from
-- the mirror node's contract results for the House's account at 00:50:09 and 00:50:14: the USDC approval and the
-- router swap. The House's reconcile then closes it from their receipts. No other database has this row.
UPDATE "decisions" SET "sent_txs" = ARRAY[
  '0xd041e4baf023c33ba3dff0018d7d19752ab7ff21e8b8ac0693e341e282eb3622',
  '0x09327e7ce52d6d4eb20fefd878d3f7e52c869a8df16a5630d5d237cb623e4253'
]
WHERE "n" = 3
  AND "execution_hash" IS NULL
  AND "agent_id" IN (SELECT "id" FROM "agents" WHERE "net" = 'testnet' AND "account_id" = '0.0.11736076');
