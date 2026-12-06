# Audit lenses run on the spec (4 Dec 2026)

Nothing is built, so the lenses ran on the spec and the research. Each finding became a condition (`capability-graph.yaml`), a rule (`01-product.md` §6), a flow state or a screen line.

**Purpose question, per place:** Markets = call a round; Series = everything about one series; Agents = find the best and make your own; Agent = run and trust one agent; Decision = prove one choice; Borrow = borrow without being liquidated; Treasury = move shared money with signatures; Portfolio = how am I doing and what happened; House = can the counterparty pay. Anything on a page that serves none of these was left out (no stats page, no news page, no separate leaderboard page).

## 1 · Object × action × instance
**Findings:** the guardian had nothing to guard without a borrow position; the order manager had no testnet venue; DCA and orders on testnet would trade at prices 45–52× off; a test account had no way out to a real wallet; agents could act where owners had no hand control.
**Rules:** D13 Borrow place; order vault on both networks; own testnet pool at the oracle price; Export key and Keep my work; "Undo its work by hand" row per kind (`capability-matrix.md` §3).

## 2 · Availability
**Findings:** Hedera-only snags (association, hollow accounts, HBAR for fees, HashPack pairing) would surface as raw errors; house limits could appear only after signing.
**Rules:** readiness function and conditions `usdc-not-allowed`, `account-not-active`, `no-hbar-fees`, `hashpack-reconnect`; limits checked as you type; label ladder.

## 3 · Account, connection and role states
**Findings:** roles are owner, agent, co-owner, visitor, outside agent; MetaMask can't sign schedules; someone else's agent must be read-only; a co-owner who isn't connected must still be reachable.
**Rules:** `agent-not-owner` with Copy as the fix; `treasury-evm-wallet`; push to co-owners (A1).

## 4 · The life of an account
**Findings:** visitor → test account → wallet needed a carry-over; returning after days needed a summary; Forget me can't delete on-chain records.
**Rules:** life table in `surfaces/web.md`; "While you were away" once; Forget me lists what stays on Hedera.

## 5 · States per flow
**Findings:** the live-round fill is asynchronous (request, then fill at the next oracle price); a round can end with no price; a proposal can expire.
**Rules:** `done: waiting` for live fills, `not-filled` with nothing charged, `round-refunded`, `proposal-expired`.

## 6 · Interruptions
**Findings:** wallet round trips on phones; an ask answered on another surface; a guardian alert during a review; network switch mid-draft.
**Rules:** interruption tables in every flow file; asks edit themselves when no longer needed.

## 7 · Time
**Findings:** rounds every 5 and 15 minutes; held prices 20 s; asks expire at entry close; proposals expire in days; seasons weekly; budgets don't expire on Hedera but agent limits can.
**Rules:** one shared 1-second clock; every countdown real; ask expiry shown; "Prices from 12 s ago" when the stream lags, "Not updating · retry" after a minute.

## 8 · Consequence safety
**Findings:** agents spending; pay-with-HBAR has two steps; delete has five.
**Rules:** read-back on every money action; budget as allowance; compensation table (`flows/00-shared-money-flow.md`); double send impossible (client reference stored first).

## 9 · Words, units and affordance
**Findings:** risk of Yes/No vs Up/Down, seat/guest/demo, allowance/budget, vault/house/AMM mixing.
**Rules:** glossary (`01-product.md` §5); cents plus "pays N×"; dollars with two decimals; no "PnL", "LTV", "LLTV" on main lines (details only).

## 10 · Identity
**Findings:** agents, assets, venues, wallets, treasuries, oracles all need marks.
**Rules:** agent pictures on Hedera; real logos for BTC, ETH, HBAR, USDC, WHBAR, SaucerSwap, Supra, Chainlink, HashScan, HashPack, Kabila, MetaMask; generated marks for treasuries; account IDs shown in full.

## 11 · Devices and access
**Findings:** HashPack on phones needs deeplinks; push on iPhone needs the installed app; the voice orb needs WebRTC.
**Rules:** deeplink path; install hint in Settings; voice hidden with reason where unsupported; keyboard path for every flow; reduced motion respected.

## 12 · Cross-surface sameness
**Findings:** voice could do its own sums; the API's quote could drift from the ticket's.
**Rules:** one quote function for ticket, agents and API; numbers in speech filled from live state; one copy source per audience.

## 13 · Speed
**Findings:** one-second prices; charts must not open blank.
**Rules:** one event stream per tab (prices, rounds, positions, agent events); ticks drawn outside React, React commits at most every 200 ms; history first; skeletons shaped like content. Budgets: Markets usable < 1.5 s on 4G; price-to-screen < 1.5 s from the oracle's second.

## 14 · Integration truth
**Findings:** `integrations.md`, with eight unknowns for the first spike.
**Rules:** every Hedera fact in the graph names its source.

## 15 · Provider failure
**Findings:** Supra, mirror node, Hashio, SaucerSwap, or OpenAI can each be down.
**Rules:** `provider-down` with last values and age; oracle failure pauses quoting (`oracle-stale`), never quotes on a bad price; an alert goes out once.

## 16 · Privacy and trust
**Findings:** memory and transcripts are personal; the HCS record is public forever.
**Rules:** only hashes of memory and prompts go on Hedera (`mem_h`, `inputs`); Privacy page names OpenAI as the AI provider; Hide amounts reaches images, push and voice.

## 17 · Findability
**Findings:** House, Decision and Proof pages are deep.
**Rules:** House linked from every ticket's limits line; every decision row and every agent mention links; run `discoverability-audit` before submission.

## 18 · Evaluators and first-timers
**Findings:** a judge without a Hedera wallet must see an agent decide and act within a minute.
**Rules:** test account; landing live card; leaderboard with house agents; `/demo` with transactions.

## 19 · Competitors and best-in-class
**Findings:** Polymarket's 5/15-minute crypto markets (Up/Down, order book), Speed Markets (fixed odds from a vault), Alpha Arena and Recall (agent competitions, equal budgets, net of deposits).
**Rules:** D1, D3, D12; leaderboard numbers recomputable from Hedera.

## 20 · Delight
**Findings:** where it can feel alive: the rolling price, the pulsing head, the result stamp, the agent's face reacting, the "You're funded" moment, share cards.
**Rules:** delight after correctness; sound only for a win and a critical alert; no sparkle icons.

## 21 · Environment
**Findings:** Reown project ID must list our domains; DORA and mirror rate limits; push needs VAPID keys and a service worker; two networks need separate operator keys; KMS keys per agent.
**Rules:** listed in the plan's accounts table; health checks for the price poller, keeper and worker on the status page.

## 22 · Two-way trace
**Findings:** every capability in the matrix has an entry on web; voice and API entries as marked; no element without a capability (Uniswap's Launches/Pool/Explore tabs are not copied).
**Rules:** `trace.md`.
