# DeFi jobs: Smart DCA, orders, borrowing with a guardian, the treasury

Sources: `../../10-build/research/03-hedera-defi-actions.md` (every venue checked live on 4 Dec), `integrations.md` §5–6.

## 1. Smart DCA
| Stage | What the person sees |
|---|---|
| Rules (agent home → Rules) | "Buys HBAR with $5 USDC every day at 09:00 UTC · size 0.5×–2× by price and volatility · budget $150 left" |
| Next buy | Ring with a real countdown "Next buy in 3:12:40"; "Expected size $6.20 (HBAR is 4% under its 7-day average)" |
| Buy done | Row: "Bought 128.4 HBAR for $6.20 · 1.24× base · why: 4% under 7-day average, volatility normal" · SaucerSwap logo (mainnet) or "our test pool" (testnet) · HashScan |
| Skip | "Skipped · price 9% above 7-day average and rising; rule says buy at 0.5× minimum, below the $0.25 floor" |
| Failed | "Swap failed: price moved more than 1% while sending · nothing was spent" (min-out from Chainlink) |
| Budget low / used | As `agents.md` §3 |
How it runs: the worker decides the size at each tick and executes the swap with `amountOutMinimum` from the oracle; a Hedera schedule (HIP-1215) is booked as the backstop tick so a missed worker run still buys at base size, and its result is logged the same way.

## 2. Orders (Order manager)
Objects live in the agent's **Orders** tab (and Portfolio → Orders). Every row: pair logos, Buy/Sell, price, size, filled %, venue logo (Order vault or SaucerSwap), placed by (agent face or "you"), age.

| Order state | Row copy | Owner actions |
|---|---|---|
| Resting | "Buy 500 HBAR at $0.0461 · 3.8% below" | Cancel |
| Moved | "Moved from $0.0461 to $0.0470 · why: price drifted up 2% in 1 h" (two records: cancel, place) | Cancel |
| Part filled | "Filled 210 of 500" | Cancel rest |
| Filled | "Filled at $0.0461 · got 500 HBAR" | — |
| Cancel pending (SaucerSwap) | `order-cancel-pending` | — |
| Cancelled | "Cancelled by {agent | you}" | — |
| Held for safety | `pool-oracle-gap` | — |
On testnet, the venue picker shows SaucerSwap dimmed with `orderbook-testnet`. The order vault on both networks is our contract: funds sit in it until filled or cancelled, fills happen when a keeper (or the Hedera schedule sweep) sees the pool price reach the order, guarded against pool-vs-oracle gaps.

## 3. Borrow (place) and the Liquidation guardian
### Borrow position flows (stepper for opening; modals for the rest)
| Action | Inputs and checks | Read-back |
|---|---|---|
| Open | Supply HBAR (wrapped to WHBAR in the same flow) · borrow USDC; a health bar moving as you type; `borrow-over-limit`, `borrow-no-liquidity` | "Supply 500 HBAR ($24.06) · borrow $12.00 USDC · health 1.54 · liquidation if HBAR falls to $0.0312 · interest 6.1% a year" |
| Add collateral / Repay / Borrow more / Withdraw collateral / Close | Same health preview; `withdraw-over-health` | New health and liquidation price |
| Protect it | Opens agent creation at step 2 with kind = Liquidation guardian and this position filled in | — |

Position card (Borrow page and Portfolio): collateral and debt with logos and dollars, **Health 1.54** with a coloured bar (≥1.5 calm, 1.2–1.5 watch, <1.2 at risk), "Liquidation at HBAR $0.0312 (−35%)", interest, the guardian's face if protected.

### Guardian states
| Health | Guardian does | Owner sees |
|---|---|---|
| ≥ target | Watches each oracle update | "Watching · health 1.62 · checks every price change" |
| Below trigger (e.g. 1.25) | Decides: repay or add collateral, and how much to reach the target, within budget | On its own: acts, toast + push "Guardian repaid $3.00 · health back to 1.50". Ask me first: critical push "Health 1.24 · guardian wants to repay $3.00" with a deadline |
| Can't reach target | Uses what budget allows | "Topped up $2.00 of $3.00 needed · budget used" + `guardian-topup-short` |
| Liquidatable (under 1.0) | Tries a top-up only if it lifts health above 1.0 within budget; otherwise warns | Critical alert on every surface; an Activity row if a liquidation happens, with what was taken |
Critical alerts ignore quiet settings and take over the screen with their fix.

## 4. Treasury and the Treasury agent
### Create a treasury (stepper)
1. Name and mark (generated). 2. Owners: you (connected wallet or test account) + others by account ID (`0.0.x`, checked as you type that it exists and is ECDSA or Ed25519) — owners get a link to open it. 3. Threshold: "2 of 3" chips; 1-of-N allowed with the warning "One owner can move funds alone". 4. Cancel key: an owner using Kabila, or the app (HashPack can't sign cancels). 5. Review: "Creates Hedera account with a 2-of-3 key · about $0.05" → done; Receive QR to fund it.

### Proposals
| State | Treasury page / proposal page | Each owner |
|---|---|---|
| Proposed by the agent (or by hand) | "Swap 2,000 HBAR to USDC on SaucerSwap · min $95.20 (oracle −1%) · expires Sat 12:00 · proposed by {agent}"; the agent's decision link with its reasoning; signatures 0 of 2 | Push "Your treasury needs your signature"; Needs-you strip |
| Signing | Approve opens the wallet step: HashPack/Kabila sign `ScheduleSign` over WalletConnect; test account signs in the browser; MetaMask gets `treasury-evm-wallet` | — |
| Waiting | `treasury-signed` "You signed · waiting for 1 more" | Others' strip updates live |
| Executed | "Executed 14:02 · got $96.40 USDC" + HashScan (schedule and inner transaction) | Toast/push "Treasury swap executed" |
| Failed at execution | "Signed by 2 of 2 but the swap failed: price moved below the minimum · nothing moved" | Agent decides whether to propose again (new decision) |
| Expired | `proposal-expired` | Cleared |
| Cancelled | "Cancelled by {holder}" | Cleared |
Owner changes and threshold changes are proposals too (a key update the current threshold must sign). Large moves never execute without owners: this is the brief's "human approval for large moves".

## Interruptions
| While | This happens | Person sees |
|---|---|---|
| Owner signing in HashPack | Another owner's signature executes it first | "Already executed · your signature wasn't needed" |
| Guardian asks first | Health recovers before approval | Ask edits itself to "No longer needed · health 1.41" |
| DCA buy in flight | Owner pauses | The buy finishes and is logged; no new buys |
| Order manager moving an order | The old order fills during the cancel | Row: "Filled before the move · new order not placed" |
