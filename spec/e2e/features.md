# Every feature

Built from: the routes in `apps/web/src/app` (28 walked by `scripts/walk_pages.py`), the API and MCP routes, PLAN §1 (F1–F34), `context/product-fidelity/`, the README and docs, and the live app on 6 Dec 2026.
Last walk: 6 Dec 2026, finished 11:45 UTC · production `https://kakehiki.84.46.247.92.sslip.io` (Hedera Testnet) · web built from `stage/s03-agents` at `661e1ef`, then `ad0b764` · built-in browser pane signed out (desktop 1024 and 1440, phone 390 × 844 in the page walker, dark and light) · docs site 32 routes × 4 views.

Signed-in journeys (calling a round, publishing an agent, borrowing, a treasury move) were **not used on this walk**: the test-account funder `0.0.11759287` holds 1 HBAR and no USDC, and the operator that pays a new agent's account holds 0.27 HBAR. Both wait on Abu's faucet click (see Depends on). They were walked on the S01–S06 acceptance runs (`context/acceptance/runs/`).

## Checklist

| # | Feature | Where (screen · code) | What a person does | What should happen | Web | Phone | Note (failures and not-used only) |
|---|---|---|---|---|---|---|---|
| F1 | Rounds, both lanes, Up/Down | Markets, series pages · `app/(app)/markets` | opens BTC 5 min, reads the next and live lanes | live price, price to beat, Up/Down at 53¢, the window chart, countdown | ✓ | ✓ | Calling one needs a funded account: not used (funder empty) |
| F2 | House vault, caps, breakers | `/house` · `house/` | reads capital, limits, safety checks | $29.54 capital, per call $0.59 (2%), side $1.18, open $2.95, every check Running | ✓ | ✓ | |
| F3 | Settlement from Supra proofs, Proof sheet, Verify | Status, Demo, decision page · `agents/verify-decision.ts` | Verify on a decision | 5 of 5 checks pass against the topic message | ✓ | – | Proof sheet on a settled round not opened this walk |
| F4 | Sell back | ticket · `trade/` | – | – | – | – | Needs an open call: not used |
| F5 | Window chart, sparklines | Markets, leaderboard | watches the live round | canvas chart moves with the price; 7-day sparklines | ✓ | ✓ | |
| F6 | Connect: HashPack/Kabila QR, MetaMask, test account | Get started panel · `wallet/` | opens the panel, HashPack | QR with its expiry, MetaMask "Install" when absent; test account shows "Test funds are out for now · we're refilling them" | ✓ | – | Test account blocked by the empty funder (true message shown) |
| F7 | Readiness before money actions | ticket, stepper · `capability-graph` | – | – | – | – | Needs a connected account |
| F8 | Pay with HBAR on mainnet | – | – | – | – | – | Mainnet markets not open ("open once the vault is funded") |
| F9 | Receive, Send, test funds, Export key, Forget me | account panel | – | – | – | – | Needs an account |
| F10 | Testnet and Mainnet as one mode | header badge, Settings · Network | switches to Mainnet and back | confirm dialog, "Mainnet markets open once the vault is funded", back in one click, toast each way | ✓ | – | |
| F11 | Create agent, 7 steps, five kinds | `/agents/new` · `agents/create-agent.tsx` | picks News trader, walks Identity → Publish signed out | draft kept in the browser, every step reachable, limits warn above the House's $0.59 cap | ✓ | ✓ | ✗ → fixed: the greyed test read said only "Sign in to make an agent"; now says why (a real model call, 25 a day) · `d424f1d`. Test read and Publish need an owner: not used |
| F12 | Agent is its own account, owner can take it back | agent Identity tab | reads it | account `0.0.11753955`, key "1 of 2: its key or yours" | ✓ | – | |
| F13 | Identity: HCS-14, HCS-11, HCS-1, ERC-8004 | agent Identity tab | reads it | topic, picture, profile, UAID, ERC-8004 #446, registration file | ✓ | – | |
| F14 | Decision loop with records before acting | agent Decisions, Demo | reads newest decisions | 369 decision records; each hold has its reason and record number | ✓ | ✓ | |
| F15 | Autonomy, asks, limits, pause, check now, delete | agent Rules tab | reads Rules as a visitor | limits with who enforces each | ✓ | – | ✗ → fixed: a visitor read "your spending limit" and "your limits" · `ad0b764`, verified live. Owner actions not used |
| F16 | Memory: knows, saw, learned | agent Memory tab | reads it | "What it saw" with each read and its rule | ✓ | – | Teach and forget need the owner |
| F17 | Decision page with Verify | `/agents/<id>/decisions/<n>` | opens one, presses Verify | record hash matches the topic message | ✓ | ✓ | |
| F18 | Leaderboards: kinds, windows, house agents | `/agents` | switches kind and 24 h / 7 days / season / all time | URL keeps both; the all-holds board explains itself | ✓ | ✓ | |
| F19 | Next-day grade, Copy an agent, calibration | leaderboard, agent page | – | calibration "–" until a first call | – | – | No calls yet to grade; Copy needs an owner |
| F20 | News trader | House Momentum, House Steady | reads its decisions | 204 and 160 decisions, every one a hold with its reason | ✓ | ✓ | No call yet. Not a fault: 8 headlines in 12 h across six feeds, 1 about BTC/ETH/HBAR (Sunday); CoinDesk answers 429 to our server about every other minute. Put to Abu as a choice (see README) |
| F21 | Smart DCA | House Saver | – | first buy 7 Dec 02:00 UTC | – | – | Not run yet by its schedule |
| F22 | Order manager | House Ladder, Demo | reads its rows | placed and moved orders on chain, records #9 and #11 | ✓ | – | |
| F23 | Borrow and the Liquidation guardian | `/borrow`, Demo | reads the market, positions | $1.56 liquidity, rate, positions riskiest first; House Guardian's repay on chain | ✓ | ✓ | Borrowing needs a wallet; liquidity is thin (Depends on) |
| F24 | Treasury and its agent | `/treasury`, Demo | reads it | "Kakehiki ops", 2 of 3 signers; 2 treasury moves | ✓ | ✓ | Making one needs a wallet |
| F25 | Voice: panel, chips, typed questions | Talk to Kakehiki | asks "What is the House?" | the explainer and a link to the House | ✓ | – | ✗ → fixed: it answered with the House agent's status · `661e1ef`, verified live. Visitor's 3 voice minutes used; typing still works |
| F26 | Push, bell | header bell | – | – | – | – | Push needs a signed-in owner |
| F27 | API v1 and MCP | `/api/v1/*`, `mcp.` host | lists rounds, leaderboard, decisions, house state | answers; `rounds_draft_enter` needs a key | ✓ | – | |
| F28 | Portfolio and Activity | `/portfolio` | opens signed out | "Connect a wallet to see your portfolio", test-account offer | ✓ | ✓ | Signed-in tabs not used |
| F29 | Settings | Connect panel gear, palette | Light theme, Hide amounts, back | theme applies at once; Hide amounts hides balances, not market prices | ✓ | – | Notifications, spending limits and data need an account |
| F30 | Search and command palette | `/` | searches agents, settings | Agents group, settings commands | ✓ | – | |
| F31 | Landing, docs, `/demo`, Terms, Privacy, Status, previews | site menu | opens each | each loads; Demo lists real transactions per feature; Status honest (Test accounts Down) | ✓ | ✓ | |
| F32 | 404, 500, offline, maintenance, first-run tour | – | opens a missing page | 404 page | ✓ | ✓ | 500, offline and the tour not forced on this walk |
| F33 | House ledger with HashScan links | `/house` Ledger | reads today | opening balances, trading result, fees, swaps, network fees, net, balances that add up | ✓ | – | Today's 58.55 HBAR of fees came mostly from rejected refill swaps before 08:34 UTC, fixed in `fd05215` |
| F34 | The House as an agent | House agent page, House topic | reads its decisions | pool trades, volatility and tie prices, each on its topic first | ✓ | – | |

✓ used and works · ✗ broken (note says what and the fix) · – not used yet (note says why)

Page walk (`scripts/walk_pages.py`, 28 routes × desktop 1440 / phone 390 × dark / light = 112 page views): no sideways scroll, no broken images, no console errors; one 404 on an old script chunk while the web app redeployed mid-walk.

## Gaps: what the code has, what a person can reach, what the product should have

| Gap | Kind | Evidence | What a person hits |
|---|---|---|---|
| A greyed test read with no reason | state not explained | `create-agent.tsx` showed `CREATE.signIn.title` | fixed `d424f1d` |
| Owner wording on a visitor's Rules tab | claim the screen contradicts | `HOME.rules.allowance`, `AUTONOMY_COPY.*.line` | fixed `ad0b764` |
| A publish stuck on our operator's HBAR showed `INSUFFICIENT_PAYER_BALANCE` | raw error | `PUBLISHING.stuck` | fixed `6438202` (plain words; it carries on by itself once refilled) |
| Borrow's example ("500 HBAR → $12.62") above the $1.56 the market can lend | example larger than the market | `copy/borrow.ts` hero line; the form caps at liquidity | the form refuses past $1.56 with the amount left |
| Portfolio offers a test account "funded with test money" while the funder is empty | promise that depends on money | `/portfolio` empty state | the Connect panel then says the funds are out |
| `/dev` | route nothing links to, on purpose | `context/e2e/discoverability.md` | internal |

## Depends on

| What | Used by | Where (code) | Now (6 Dec 11:40 UTC) | What a person sees when it fails | Watched? |
|---|---|---|---|---|---|
| Test-account funder `0.0.11759287` | F6, judge link `?judge=` | `apps/worker/src/funder/` | 1 HBAR, 0 USDC | "Test funds are out for now · we're refilling them"; Status: Test accounts Down | Status page |
| Operator `0.0.6257546` | F11 publish (8 HBAR per agent, 2.5 per guardian) | `agents/provision.ts` | 0.27 HBAR | publishing waits ("our fee account is being refilled") | no |
| House agent's HBAR `0.0.11736076` | F1, F2, F34 | `house/`, `HouseAgent` | 7.9 HBAR; ≈ 0.5 HBAR an hour since the fix | under 5 HBAR it stops taking new calls (payouts never stop), ≈ 19:00–20:00 UTC today | House page, Status |
| House agent's USDC | refills of its HBAR, payouts | `house/saucer.ts` | $1.79 | refill blocked: "Waiting for HBAR sent to the House" | House page |
| Our WHBAR/USDC pool `0.0.11736691` | House refill, testnet DCA, Order manager fills | SaucerSwap V2 pool | 5.17 HBAR, 0.31 USDC | refill swaps blocked ("can't pay within 1% of the oracle") | House decisions |
| Borrow market liquidity | F23 | Morpho Blue `0.0.11734381` | $1.56 of $2.00 lent | borrow capped at $1.56 | Borrow page |
| House agents' fee floats | F20–F23 | `agents/float.ts` (topped up from the House) | Steady 4.33, Momentum 3.73, Saver 6.51, Ladder 5.73, Guardian 2.15 HBAR | an agent under 0.6 HBAR can't act; a top-up to 8 takes ≈ 5 HBAR from the House | Status |
| Archiver `0.0.11736080` | F3 price proofs on Hedera | `apps/archiver` | 3.49 HBAR | proofs stop being kept | Status |
| Visitor voice minutes | F25 | `who.ts` | 3 a day per IP | "Today's 3 voice minutes are used · back in 13 h"; typing still works | – |
| News feeds | F20 | `packages/agents/src/news/rss.ts` | 6 feeds reachable; CoinDesk 429 about every other minute | the traders hold for want of fresh news | no |
