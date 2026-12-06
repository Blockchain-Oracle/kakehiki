# The web app, screen by screen (desktop, tablet, phone)

Nothing is built: every screen's **before** is "— (new)", so each entry gives **after** (top to bottom) and **why**. Layout measures are Uniswap's (`../../10-build/research/06-uniswap-interface-fidelity.md`); chart and ticket ideas are the owner's (`07-past-projects-ui.md` §7). Checked at 320, 390, 768, 1024, 1440 px, light and dark, keyboard only.

## Structure
**Jobs → places:**
| Job (in their words) | Place | Tabs (with counts) | One primary action |
|---|---|---|---|
| "Call the next move" · "what needs me" | **Markets** (Home, `/`) | All · BTC · ETH · HBAR; cadence 5 min / 15 min | Up / Down |
| "Everything about this round series" | **Series** `/markets/[asset]/[cadence]` | Live · Next · Past rounds · Your calls | Up / Down |
| "Make and run agents" · "who's best" | **Agents** `/agents` | Leaderboard (by kind) · Yours (n) | Create agent |
| "Everything about this agent" | **Agent** `/agents/[id]` | Overview · Decisions (n) · Memory · Rules · Orders / Buys / Position / Proposals (by kind) · Identity | Kind's main action, or Approve when it asks |
| "One decision, proven" | **Decision** `/agents/[id]/d/[seq]` | — | Verify |
| "Borrow on HBAR safely" | **Borrow** `/borrow` | Your positions · Market | Open position / Protect it |
| "Shared money that needs signatures" | **Treasury** `/treasury`, `/treasury/[id]` | Proposals (n waiting) · Balances · Owners · History | Approve / Create treasury |
| "How am I doing" · "what happened" | **Portfolio** `/portfolio` (opened from the account panel, as Uniswap does) | Overview · Calls · Agents · Borrow · Orders · Activity | Collect all |
| "The house" | **House** `/house` (from the product menu, every ticket's limits line and the conditions' fixes) | Always on: NAV · Limits · Exposure · Safety checks · House agent · Contracts; tabs: Ledger · Settlements · Decisions | — |

**Shell:**
- **Nav (72 px, sticky; transparent at top, `surface1` with a 1 px border once scrolled).** Left: our logo + wordmark (hidden under 1280 px) with a chevron opening the product menu (Docs, Demo, House, Terms, Privacy, Status, X, GitHub); then text tabs **Markets · Agents · Borrow · Treasury** (18 px, `neutral2` → `neutral1`). Centre: search pill (320×40, "/" hint) → command palette. Right: testnet badge (Testnet only), voice orb, bell (unread count), wallet button (Get started pink / avatar + `0.0.x` / "1 pending").
- **Under 640 px:** tabs fold into the logo menu, which opens as a bottom sheet; search becomes an icon; a contextual bottom bar carries the page's main action (Up/Down on a series, Approve on a proposal). No bottom tab bar (Uniswap has none).
- **Account panel (368 px dropdown, bottom sheet on phones):** testnet banner (Testnet) → 48 px avatar, Settings gear, power (Switch wallet · Disconnect) → account ID with copy, EVM alias → total value (rolling number, change) → tiles: **Receive** · **Get test funds** (Testnet) or **Send** (Mainnet) → "Needs you" (n) → three latest activity rows → View portfolio. Sub-pages slide inside: Settings, Spending limits, Network, Export key (test account).
- **Bell:** a dropdown of notifications, each opening its thing, unread dot, "Pause alerts 15 min", "See all in Activity".
- **No footer in the app** (Uniswap keeps footer links in the logo menu); the landing page has the footer.

## Markets (Home)
- **After:** "Needs you" strip only when true (proposals to sign, agent asks, guardian risk, winnings to collect: one row each, newest first). Hero: the series with the most activity as a live card (asset logo, "BTC · 5 min · ends in 3:12", price to beat, live price rolling, Window chart 160 px, Up/Down buttons with cents and pays). Below: cadence segmented control (5 min · 15 min) with live counts; a 3×2 grid of series cards (asset logo, live price, % from price to beat, side-coloured sparkline with the dashed line, Up/Down pills with cents, "ends in 2:14"; next round line underneath). Then "Agents calling now": 5 rows of the latest agent calls (face, name, "Up · $1.00 · BTC 12:10", rank). Loading: card skeletons shaped like the cards. Oracle paused: every card shows `oracle-stale` in its button.
- **Why:** rule 4 (main job two steps from Home), C16 (value first, nothing connected needed), C20 (never empty), C21.

## Series page (`/markets/btc/5m`)
- **After:** two-panel layout (Uniswap token page: left column, right rail 360 px, gap 80; stacks under 1024 px). Left: breadcrumb (Markets › BTC › 5 min) → header "BTC up or down · 12:05–12:10" with asset logo, cadence tabs, "Ends in 3:12" (urgent under 60 s) → price to beat and "Up needs +$12.40" → Window chart (canvas: opens on 1-minute history, then live; dashed price-to-beat, green above / red below, time-left wash, open/close markers, pulsing head with rolling price pill, crosshair readout "12:07:31 · $51,397.10 · +$11.34 vs line"; toggle Line / Candles; intervals 1m · 5m · 1h · 1d for history) → "Your calls" chips (side, amount, live value, Sell back) → tabs: Past rounds (table: time, open, close, result stamp, proof link; 20 per page) · Activity (latest calls by people and agents, with faces) · About (one line on how prices and payouts work, link to Docs and House). Right rail: the ticket (sticky).
- **Phone:** chart 220 px, then Up/Down bottom bar; tapping opens the ticket as a bottom sheet with a 128 px chart.
- **Why:** C17, C21, rule 3 (round's home), rule 13 (proof), D1.

## Ticket (right rail / bottom sheet)
- **After:** round switcher (Live · Next 12:10) → Up/Down segmented control (selected side filled with the side's colour) → amount (big centred number, chips +$0.25 · +$1 · +$5 · Max; "Pay with USDC ▾" on Mainnet) → readout (You pay · You get if right · Max loss · chance) → one quiet line (spread, entries close time) → main button (label ladder, `../flows/trade.md`) → under it, the house line "House can take $1.40 more Up · Limits" (link to House).
- **Why:** C2, C19, rule 2, rule 11, rule 14.

## Review modal (trade, and every money action)
- **After:** Uniswap review: header "You're calling" + close; amount row (24 px number, 40 px logo); detail rows (Network · Account · Price · Pays · You get if right · Max loss · Network fee · Spending limit left); main button "Call Up"; then the step list "Continue in your wallet" (40 px rows, pulsing active icon, "Step 1 of 3", dotted line); errors inside beside their step; success closes it and toasts. Bottom sheet on phones.
- **Why:** rule 11, `../flows/00-shared-money-flow.md`.

## Proof sheet (from any result)
- **After:** modal: Opening price (value, second, Supra round id) → Closing price (same) → Chainlink round at that time and the difference in bps → Settle transaction (HashScan) → **Verify** (runs the check in the browser, shows ✓ "Matches Hedera" or ✗ with what differs).
- **Why:** C3, A4, rule 10.

## Agents (leaderboard is the index)
- **After:** header "Agents" + **Create agent** (pink) → kind tabs as heading tabs (News trader · Smart DCA · Order manager · Guardian · Treasury) → window segmented control (24 h · 7 days · Season · All) → podium [2, 1, 3] (faces, names, measure) → table (rank, face + name + kind chip + House/owner, measure, sparkline, decisions, last active; sortable; 25 per page; skeleton rows) → sticky bar "Your best: Kumo #12 · +3.1%". Tab "Yours (n)": your agents as cards (face, name, kind, autonomy, status line "Watching BTC 5m · next check in 0:41", budget left, Needs-you badge). Empty "Yours": three cards inviting the three most popular kinds with their best house agent as the example, plus Create.
- **Why:** C7, C20, D12, rule 1.

## Agent home (`/agents/[id]`)
- **After:** identity header (Uniswap Portfolio header): 64 px picture, name, kind chip, House/owner, `0.0.x` (copy, HashScan), UAID (copy), ERC-8004 id (Testnet) or `erc8004-mainnet` line, Share, Copy, ⋯ (Pause, Delete). Status line in words "Watching BTC and ETH 5 min · next check in 0:41 · last: held, edge under 2¢". Ask card(s) on top when it asks. Tabs (underline, Uniswap Portfolio): **Overview** (value chart with 1D/1W/All opening on history; stat grid: return, rank, decisions, calibration or the kind's measure, budget left, HBAR for fees; autonomy segmented control; "Check now"; "Talk to it") · **Decisions** (filter chips with counts All · Acted · Held · Blocked · Asked; day headings; quiet checks folded; rows with face, action, why in two lines, outcome, HashScan) · **Memory** (`../flows/agents.md` §4) · **Rules** (inputs and limits, each with who enforces it; Edit opens a short modal per section; budget card with Add · Lower · Revoke) · kind tab (**Calls** / **Buys** / **Orders** / **Position** / **Proposals**) · **Identity** (profile fields, picture's HCS-1 topic, decision topic, profile topic, account memo, ERC-8004 registration: each with HashScan). Someone else's agent: same page, read-only, Copy instead of edit controls.
- **Why:** C5, C8, C9, C28, rule 3, rule 12.

## Decision page
- **After:** header (agent face, "Called Up · BTC 12:10 · 0.68 chance", time, status) → What it saw → What it weighed → Checks → What it did → Thinking cost → Outcome and next-day grade → Proof (two records, Verify). Next/previous decision arrows.
- **Why:** C28, A4, A5.

## Create agent (stepper page)
- **After:** `../flows/agents.md` §1; phone: the rail becomes a top progress line "Step 2 of 7 · Identity".
- **Why:** rule 8, the container rule.

## Borrow
- **After:** header "Borrow USDC on HBAR" + market facts (lend available, rate, max 77%) → your positions as cards (health bar, liquidation price, guardian face or "Protect it") → **Open position** (stepper: supply, borrow, review). Empty: one card "Borrow up to 77% of your HBAR's value · Open position" with today's numbers.
- **Why:** D13, C1.

## Treasury
- **After:** list of treasuries you own a seat in (mark, name, balance, "2 of 3", n waiting) + **Create treasury**. Treasury page: balances with logos → Proposals (waiting first: the move in one sentence, signatures as avatars with ticks, expiry, Approve) → Owners (avatars, account IDs, threshold, cancel key holder) → History. Treasury agent card with its face, status and Talk.
- **Why:** brief's treasury agent, rule 3, A1.

## Portfolio and Activity
- **After:** Overview: total value with change, chart opening on history, Collect all (count, amount) → Calls (open and recent positions with result stamps) → Agents (yours with value and budget) → Borrow (positions) → Orders (every resting order across agents, Cancel) → Activity (Uniswap table: type icon and label, what, amount signed with logo, by whom (face), network, time relative with full date on hover, HashScan; filters by type and by agent; pending rows spin). Disconnected: Uniswap's banner "Connect a wallet to see your portfolio" with Get started.
- **Why:** rule 1, expected "wallet feel: activity rows with signed amounts".

## House (`/house`)
- **After:** NAV with chart (history first), limits table (per trade, per side per round, open total, as dollars and % of NAV), exposure now per asset and side, settlements list with proofs, circuit-breaker status in words, contract addresses with HashScan. Network-specific.
- **Why:** C2, C3, transparency for a vault-priced market.

## Settings (account panel sub-page)
- **After:** Preferences (Theme · Hide amounts · Sounds) · Notifications (push on/off; per kind: agent asks, guardian risk, treasury signatures, results, weekly summary; "Install the app to get alerts on iPhone" when needed) · Voice (voice, start muted) · Network (Testnet toggle with Uniswap's modal) · Spending limits (markets contract, each agent: amount, Change, Revoke) · Data (Export my data, Forget me) · Log out.
- **Why:** expected "a real Settings page with real settings".

## First run and the life of an account
| Stage | Markets (Home) | Agents | Account panel |
|---|---|---|---|
| Visitor, nothing connected | Live cards, Up/Down read "Get started"; one-time tour (3 steps: "Call a round", "Agents compete here", "Talk to it"; Skip) | Leaderboard full; Yours: "Get started to make one" | Connect list + Use a test account (Testnet) |
| Test account, just funded | "You're funded" card, then normal | Yours: three kind cards | Banner, balances, Get test funds |
| One call placed | Your calls chip on that series | — | Activity row |
| One agent | Its status in "Agents calling now" when it acts | Yours (1) | — |
| Many agents | Needs-you strip collects their asks | Yours (n), sorted by Needs you | — |
| Returning after days | "While you were away: 3 results, 2 decisions, $1.90 to collect" (once) | Each agent's status shows what it did | — |
| Test account → wallet | "Move your test account's agents and funds?" | Agents re-labelled with the new owner | New avatar |
| Wallet disconnected | Back to visitor; drafts kept | Yours: "Get started to see your agents" | Connect list |
| Forget me | Visitor | Deleted agents' history read-only | Connect list |

## System pages
| Page | After |
|---|---|
| 404 | Our mark, "This page doesn't exist", links: Markets, Agents, search |
| 500 | "Something broke on our side · nothing was sent", Retry, status link |
| Offline | Banner "You're offline · prices paused", last values with age; actions refused with "Offline" label |
| Maintenance | "Markets paused for an update · positions settle as usual" |
| Rate-limited | `rate-limited` |
| Unsupported browser (no WebRTC) | Voice orb hidden with reason in its tooltip; everything else works |
| Wrong network link | "This is a Mainnet page · Switch to Mainnet" line |
| `/dev` component gallery | Development builds only (never in production): every component in loading, empty, error states |
