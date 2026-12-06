Read-only. Do not edit, create or delete any file.

Pre-mortem for stage S08 ("Away and everywhere") of the Kakehiki hackathon build (Hedera testnet, Next.js 16 web app + a Node worker, Postgres via Drizzle, deployed on Coolify). Imagine it is 10 hours from now and S08 shipped broken or failed its "Done when" (a push opens the waiting ask on a phone, an MCP client drafts a trade that a key signs, and Forget me lists what stays on Hedera).

Read first:
- context/acceptance/S08.md (the stage's acceptance list and the facts it rests on)
- context/product-fidelity/surfaces/away-api-and-record.md, context/product-fidelity/graph.md (API refusal shape), context/product-fidelity/flows/money.md §7
- The code it extends: apps/worker/src/agents/push.ts, apps/worker/src/main.ts (lines 110-160), apps/web/src/app/api/push/route.ts, apps/web/src/wallet/push.ts, apps/web/public/sw.js, apps/web/src/markets/call-tx.ts, apps/web/src/markets/refusal.ts, apps/web/src/server/session.ts, apps/web/src/server/requester.ts, packages/db/src/schema/agents.ts (push_subscriptions, accounts), packages/core/src/graph.ts (conditions), apps/web/src/shell/account-panel/settings-page.tsx, apps/web/src/portfolio/

List the most likely causes of failure, ranked by likelihood × damage, each with the concrete check or design change that prevents it, citing file:line where the risk lives. Cover at least:
1. Web push on iOS (Home Screen app only, 16.4+), Chrome/Android, the service worker's `userVisibleOnly` rule, VAPID subject, payload size, TTL/urgency, a stale subscription after a re-subscribe, the per-device kinds and Hide amounts being out of sync with Settings.
2. Sending each kind exactly once (cool-downs and "once" across worker restarts and two networks), "only when the person isn't on the site" for results.
3. A draft that is an unsigned Hedera ContractExecuteTransaction for someone else's account: transaction ID and valid-start window (120 s) vs. the round's entry window and quote drift, node account IDs, `Transaction.fromBytes` → sign → execute by a different SDK, ECDSA vs ED25519 callers, the EVM `{to,data,gas}` alternative through the JSON-RPC relay, USDC association and the vault's spending limit, the dry run from an account with no EVM alias (long-zero address), and the 2% slippage on min payout.
4. API keys: hashing, showing once, scoping to a network and an account, a draft for another account, rate limits per IP behind Traefik (which header is real), abuse of the open read endpoints.
5. The MCP server: SDK 1.32 Streamable HTTP in stateless mode behind Traefik (SSE buffering, timeouts), passing the Authorization header through to tools, tool input schemas with zod, what clients (Claude Code, MCP Inspector) need to connect.
6. Forget me and Export: deleting across every table that holds the account's off-chain data without breaking foreign keys or another account's rows, a live agent refusal, the test account's browser key, and what an export must never include (sealed agent keys, other people's data).
7. "While you were away" and lastSeenAt: a write per page view, showing once, two tabs.

Write about 900 words at most. Evidence with file:line wherever the risk is in existing code.
