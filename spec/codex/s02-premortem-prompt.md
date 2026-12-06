Read-only. Do not edit, create or delete any file.

You are reviewing the plan for stage S02 of Kakehiki, a Hedera testnet/mainnet app where people and AI agents trade 5- and 15-minute Up/Down crypto rounds against an oracle-priced house vault. S01 (contracts, keeper, archiver, House agent) is built and running on testnet. S02 is the web app: shell, connect (HashPack, Kabila, MetaMask, a browser test account), trading screens, money state machine and reconciliation, House page and ledger.

Read these yourself:
- `context/acceptance/S02.md` (the acceptance list under review, including its 15 decisions)
- `context/10-build/PLAN.md`: the S02 block (search "### S02"), §1 features, the architecture section (lines ~70–90), and decision rows D25, D28, D30, D31, D33, D36, D37, D40, D41, D46, D52, D53, D54, D55
- `context/product-fidelity/surfaces/web.md`, `flows/money.md`, `flows/trade.md`, `flows/00-shared-money-flow.md`, `capability-graph.yaml`, `graph.md`, `integrations.md`, `trace.md` (rows 1, 4, 16, 44–48)
- `context/requirements.md` rows R14, R24, R27, R29, R30, R50, R51, R52, R55, R58
- The code that S02 builds on: `apps/web/` (what exists), `packages/core/src/` (market.ts, quote.ts, the ABIs and NETWORK_CONFIG), `packages/hedera/src/`, `apps/worker/src/` (what the worker already serves: db tables in `packages/db`, SSE or none)
- `refs/` may hold cloned SDKs (hedera-wallet-connect among them); read code there, never run it.

Pre-mortem: assume S02 shipped and failed in front of a judge. Find the most likely causes, ranked. In particular:
1. Decision 7: can a HashPack account with an Ed25519 key send a contract call through `hedera_signAndExecuteTransaction` over the WalletConnect session, and does the hedera-wallet-connect version in this repo support it? What breaks for a USDC allowance (`AccountAllowanceApproveTransaction`) vs an EVM `approve`?
2. Decision 15 and R24: can a test account per visitor really be funded from what testnet offers (Circle's faucet, the portal faucet, our operator), and what happens when the stock runs out mid-judging?
3. The money state machine and reconciliation: where can a transaction be double-sent or shown wrongly, given the mirror node lags consensus by 10 s or more (measured in S01)?
4. Live data: SSE from where (the worker has no HTTP API for prices yet?), Next.js 16 route handlers, 1.5 s from oracle second to screen.
5. Anything in the acceptance list that the contracts or worker of S01 can't actually support, or a state S01 can produce that S02 has no words for.
6. Anything missing that a senior team would ship for this product type.

For every finding give file:line evidence, the failure a judge would see, and the fix. No praise, no summary of the plan. At most 1,200 words.
