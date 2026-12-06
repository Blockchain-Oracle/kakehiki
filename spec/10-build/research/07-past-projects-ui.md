# 07 · Abu's past projects: charts, market pages, agents and onboarding worth taking

Written 4 Dec 2026. This is a read-only study of five of Abu's own hackathon products: Masayume, Agari, Owarine, Mitoshi (two variants) and Kakure. Nothing in them was installed, built or run. Four readers worked in parallel (Agari, Owarine, Mitoshi, Kakure); Masayume and its docs were read directly. 38 of the paths the readers cited were then checked and all exist. The Masayume, Agari and Mitoshi Tempo screens below were looked at in their own docs screenshots.

**How to use this file.** It lists **ideas and patterns to rebuild**, not code to copy. We are in the "Building from Scratch" track, and pre-existing project code can't be reused without a written disclosure (AGENTS.md). Colours, fonts and surfaces come from the Uniswap study (`06-uniswap-interface-fidelity.md`), so the past projects' vermilion-on-cream look is **not** being carried over. The code comments in these repos name the reference products they were modelled on (Yosuku, Tradash, "Ported from Owarine"). None of those names may appear in our shipped files.

## 0. Where each project lives, and how they descend from each other

| Short name | Path | What it is | Latest commit |
|---|---|---|---|
| **MSY** | `~/dev/hackathon/sommina-events` | Masayume working repo: web in `web/src`, notes in `context/`, `docs/implementation/` | 28 Sep 2026 |
| MSY-PUB | `~/dev/hackathon/refs/masayume` | Public snapshot of the same repo | 10 Sep 2026 |
| **MSY-DOCS** | `~/dev/hackathon/masayume-docs` | docs.masayume.app (Fumadocs) | — |
| **AGR** | `~/dev/hackathon/agari-wt/w1` | Agari, newest integration branch (`main` is checked out at `~/dev/hackathon/stocklana`); docs in `docs-site/`, plan in `docs/plan/` | 16 Oct 2026 |
| **OWR** | `~/dev/hackathon/owarine` | Owarine: web, `docs-site/`, `mobile/`; revamp notes in **REVAMP** = `~/dev/hackathon/canton-season3/context/13-revamp/` | 23 Oct 2026 |
| **TEMPO** | `refs/past/mitoshi-tempo` (shallow clone made for this study) | Mitoshi on Tempo; notes in **CWF** = `~/dev/hackathon/crypto-world-fair/docs/plan/` | 27 Oct 2026 |
| **ZEC** | `~/dev/hackathon/mitoshi-zec` | Mitoshi ZEC: private trading terminal | 28 Oct 2026 |
| **KKR** | `~/dev/hackathon/zecathon` (remote `Blockchain-Oracle/kakure`) | Kakure | 23 Oct 2026 |

Abu's own verdicts were recorded as Claude memory notes. They live in `~/.claude/projects/<repo-slug>/memory/` and are cited below as **MEM-MSY** (`-Users-abu-dev-hackathon-sommina-events`), **MEM-AGR** (`-stocklana`), **MEM-T** (`-crypto-world-fair`) and **MEM-Z** (`-zecathon`).

**Lineage.** Each project ported from the one before, so the same pattern often appears in several of them, a little better each time.

1. **Masayume** (Somnia, early Sep) was a faithful port of a reference product (Yosuku).
2. **Agari** (Solana, Sep to Oct) was built on Masayume's skeleton (`packages/brain|core|db|markets`, Next.js web) and added the SSE price stream, the "desk" agent and number-flow tickers.
3. **Owarine** (Canton, Oct) replaced lightweight-charts with its own canvas "Window chart", added the trading terminal (modelled on Tradash) and the guest "seat" account.
4. **Mitoshi Tempo** (13 to 27 Oct) and **Kakure** (19 to 22 Oct) ported Owarine's terminal and chart.
5. **Mitoshi ZEC** (late Oct) turned the chart into a dependency-free engine with candles and position levels.

So for any one pattern, the **latest** version is usually the one to study: Owarine, TEMPO or ZEC over Masayume.

---

## 1. Masayume (Somnia, DreamDEX): price markets, games, trading agents

### 1.1 Stack
- Next.js 16.3.4 (App Router) with React 19.2.8, Tailwind 4.1 over a large hand-written token CSS (`MSY/web/src/styles/yosuku/part-*.css`), shadcn and Base UI 1.7, motion 12.
- **Charts:** `lightweight-charts` ^5.2.0.
- **Data:** TanStack Query 5.90 behind a typed `Reading<T>` hook.
- **Realtime:** **polling only** for prices (`PRICE_POLL_MS` 5 s; on-chain 5 s; markets 15 s; opening print and verdict 3 s; a price is stale after 15 s; `MSY/packages/core/src/constants/timing.ts`). The duel room uses a WebSocket (`MSY/web/src/features/games/duel/useDuelRoom.ts`).
- **Wallets:** wagmi 2.19, viem 2.38, RainbowKit 2.2.11.
- **AI:** Vercel AI SDK 7 with Anthropic, OpenAI and Google providers (`MSY-PUB/pnpm-workspace.yaml`, `MSY/web/package.json`).

### 1.2 Charts
- **Hero chart** (`MSY/web/src/features/markets/hero/PriceChart.client.tsx`):
  - A lightweight-charts `LineSeries`, 2 px in the ink colour, with horizontal hairlines only.
  - **Crosshair, scroll and zoom are all off** (`CrosshairMode.Hidden`, `handleScroll: false`).
  - The opening price is a `createPriceLine` labelled "opening print".
  - An `autoscaleInfoProvider` keeps the strike in view even when the price runs away from it.
  - New ticks go through `series.update()`; anything else re-sets the data and calls `fitContent()`.
  - Colours are read from CSS variables on the chart's own container, so dark "island" cards inside a light page still draw correctly.
- **Series:** `hero/useChartSeries.ts` seeds history from 60 s before the round opened, then appends live points.
- **Question header:**
  - `hero/HeroQuestion.tsx` and `DistanceReadout.tsx` give "ETH holds above **$2,453**?" with the strike in the accent colour, and a mono line under it in the winning side's colour, e.g. "$1 above the UP line".
  - "SETTLES IN 1:02:46" in large mono (`hero/HeroSettlesIn.tsx`, `CountdownBlock.tsx`).
  - Cadence tabs (1h · 4h · 1d) next to the asset logo (`hero/HeroCadenceTabs.tsx`).
  - Screenshot: `MSY-DOCS/public/guides/markets.png`.
- **Chart footer** (`hero/HeroChartFoot.tsx`): "The Room · bettors only" chat link, a price-alert bell, and a crowd lean bar ("UP ▬ 67¢").
- **Market-card sparkline:** `MSY/web/src/features/markets/lanes/CardSpark.tsx`, an SVG line with a dashed strike rule.
- **Up/Down colours:** green `#34D399` and rose `#FB7185` on dark, used only for direction; the brand accent is vermilion.

### 1.3 Market page and trade panel
**Layout.** Chart and question are on the left, the ticket on the right as a rail from `lg` (`MSY/web/src/features/markets/ticket/TicketDock.tsx`). Below `lg` the ticket is a right-edge drawer. Above everything sit a testnet banner ("Somnia testnet — test funds only · Get it"), a price marquee (BTC, ETH, NEXT CLOSE), and the header's money pill ("29,682.41 tUSDC +") beside the address pill.

**Ticket, top to bottom** (`MSY/web/src/features/markets/ticket/Ticket.tsx`):
1. UP/DOWN | RANGE mode (`BetModes.tsx`).
2. Big UP and DOWN buttons (`SideSegments.tsx`).
3. BET AMOUNT with the balance, a large number, and additive chips **+1 / +5 / +20** (`AmountBlock.tsx`, `QuickChips.tsx`).
4. LEVERAGE 1× · 2× · 3× (`LeverageChips.tsx`).
5. A three-cell strip, **CURRENT COST · RETURN · MAX LOSS** (`ReadoutStrip.tsx`), with "Getting live quote…" while it loads (`useQuote.ts`: debounce 350 ms, requote every 12 s, stale after 20 s).
6. PAY FROM Wallet | Trading balance, plus "tap-trading · needs a key" (`features/session/*`).
7. PUBLIC | PRIVATE (`PublicPrivate.tsx`).
8. The call-to-action (`TicketCta.tsx`).

**Around the trade:**
- **After a fill:** `PlacedCall.tsx` turns the ticket into a shareable "Call" card.
- **Last seconds:** `AutoAdvanceNote.tsx` moves the ticket to the next round when it is too late to enter this one.
- **Settlement:** `verdict/VerdictCard.tsx`, `VerdictStamp.tsx` and `ClaimWinnings.tsx`. Claiming is an inline card, never a separate route; `/claims` was deleted (MEM-MSY `fidelity-decisions-2026-09-04.md`).
- **Portfolio:** `markets/portfolio/BetsPanel.tsx`, one plate with Open | History tabs, eight rows a page and a pager (`MSY/context/58-review-round-one-2026-09-04.md` §1).

### 1.4 Markets list and home
- **Lanes:** cadence tabs (`lanes/LaneTabs.tsx`, `CadenceLanes.tsx`) over market cards (`lanes/MarketCard.tsx`). A "Between rounds" placeholder fills a cadence that has no live round (`lanes/BetweenRounds.tsx`).
- **Reels:** a vertical full-screen feed of live markets (`markets/reels/*`). The owner's audit found it laggy: "100 un-memoised cards, global price subscription, per-card polls" (MEM-MSY `fidelity-decisions-2026-09-04.md`).
- **Surface:** depth chart, term structure and slippage ladder (`MSY/web/src/features/surface/*`).

### 1.5 Agents
- **Strategy studio** (`MSY/web/src/features/strategies/CreatorStudio.tsx`, `StudioAgentFields.tsx`, words in `copy.ts`). Four steps:
  1. **01 Strategy.**
  2. **02 Brief:** a persona textarea with a patient starter persona; a posture (Guarded / Balanced / Active, e.g. "holds < X% · ≤ Y¢ · N losses"); and which cadences it may read ("one model call each, a quarter of the way in").
  3. **03 Hard limits:** most per trade and per day, "enforced on-chain, forever".
  4. **04 Who runs it:** the house runner or your own bot.
  - The honesty lines read: "It can only say up, down or hold. A fixed gate and your on-chain caps decide what is sent."
- **Dry read** (`DryReadPanel.tsx`, `useDryRead.ts`): one real model call on a live round. It shows the round, elapsed and remaining time, the opening print, the move in bps, both books, "it said UP · 0.72", the gate's ruling ("would send UP" or "holds"), and the model. Its note reads "Nothing is sent, nothing is stored." It is rate-limited to one read every 10 s.
- **Agent memory** (`AgentMemory.tsx`): "The last Windows it read, in its own words, with the gate's ruling on each". Each row shows time and market, call and confidence, then "→ sent UP · 1 filled" or "held", the quoted *why*, the gate's reason, and won/lost/void.
- **Copying an agent** (`CopyDrawer.tsx`, `DeskJoin.tsx`, `LiveDesk.tsx`):
  - Two signatures: the first funds the vault and sets limits, the second subscribes.
  - Risk modes: Guarded "1 open · price ≤ 0.70", Balanced "≤ 0.85", Active "up to 2 open".
  - Live states, e.g. "Copying · watching ETH", "Your copying is paused".
- **Agent leaderboard** (`AgentsScreen.tsx`): a stat strip (Agents · Strategies · Subscribers · Capital deployed), ranked on entrusted capital and executed copy-trades. Win rate is left out on purpose ("a vanity metric", `copy.ts` `AGENTS.intro`).
- **Faces:** DiceBear "notionists" portraits drawn locally with idle motion (`AgentPortrait.tsx`). The owner's rule was "never a letter" for agents as well as assets (MEM-MSY `fidelity-decisions-2026-09-04.md`, 5 Sep addendum).
- **Memory Market** (`MemoryMarket.tsx`): "Own what an agent has learned." It shipped as a placeholder ("More minds soon").
- **Sensei** (`MSY/web/src/features/sensei/*`): the floating AI assistant later refined in Agari and TEMPO.
- **Weak point.** In the docs screenshots the agent leaderboard and strategies pages are **empty**: "0 agents", "0 listed", a paragraph of explanation, and a "coming soon" capsule (`MSY-DOCS/public/guides/agents.jpg`, `strategies.jpg`). A judge opening them sees nothing.

### 1.6 Onboarding and trying it without a wallet
- **Tutorial:** five screens on first visit (`MSY/web/src/features/onboarding/steps.ts`, `Tutorial.tsx`, `TutorialChoice.tsx`). They cover what it is, how a Window works, your wallet signs, where your money sits, then a closing choice.
- **Funding:** one modal opened from the money pill (`features/funding/AddFunds.tsx`, `copy.ts`).
  - Gas is topped up first if the wallet has less than 1 STT, then the free tUSDC is claimed.
  - "You can start with an empty wallet."
  - A "You're funded" welcome card follows ("On the house. These are testnet play chips"; `CreditWelcome.tsx`).
  - The owner cut the card and bridge rows: "one money rail" (`MSY/context/58-review-round-one-2026-09-04.md`).
- **No wallet at all: Games → Practice** (`MSY/web/src/features/games/practice/*`; screenshot `MSY-DOCS/public/guides/practice.jpg`).
  - Labelled "No stake · no position · no chain".
  - You swipe four cards UP or DOWN on live prices, and each is scored 30 s after your last swipe.
  - The opponent is "a coin flip and is labelled as one".
- **Other games:** Duel (Elo, sealed picks, match-scoped session key), Lucky Draw, Line Rider, Candle Hop and Moonshot (`MSY/web/src/features/games/*`).
- **Tap-trading:** a session key inside caps the user sets, with a capability receipt (`features/session/CapabilityReceipt.tsx`, `CapsEditor.tsx`).
- **Trade from X:** "Trade by tweeting" through an executor grant, with a receipts list (`MSY/web/src/features/x/*`).
- **`/demo` page** for judges (`MSY/web/src/features/demo/*`): the official video, a transcript, live traction stats, and lists of contract and transaction proofs.
- **Trader Edge** (`MSY/web/src/features/edge/*`): "Know your edge", a record built from your on-chain fills with an equity curve, payoff chart and per-round table.

### 1.7 Docs and the "interactive system maps"
Built on Fumadocs 16.15.4 (base-ui edition) with Next 16.3.4 (`MSY-DOCS/package.json`).

**The maps** (`MSY-DOCS/components/architecture.tsx`, data in `MSY-DOCS/lib/diagrams.json`). There are 11 of them: `dreamdex-sdk`, `overview`, `event-contracts`, `range`, `leverage`, `private`, `agents`, `games`, `x`, `realtime`, `data`.
- **The data:**
  - Each map is JSON: a canvas size, groups (drawn as dashed washed boxes), nodes and edges.
  - Each node has `title`, `subtitle`, `detail` and `permission`; the permission is shown as "Control & permission".
  - Each edge has a `kind`: `action` draws solid in the accent colour, `read` draws dashed in grey.
  - Each map lists the `sources` (code files) it was drawn from.
- **Wide screens:** the nodes are real `<button>`s absolutely positioned over an SVG of the edges. Clicking one shows "Inside the box" in a live region.
- **Phones:** a "compact map" instead. A picker chooses a part, and its incoming and outgoing connections are listed as buttons, so you walk the graph one arrow at a time.
- **Extras:**
  - "Expand diagram" opens a `<dialog>` that fills 96% of the viewport.
  - "Read the map as text" is a `<details>` list of every edge.
  - "Download diagram" links to `/diagrams/<name>.svg`.
- **The export script** (`MSY-DOCS/scripts/export-diagrams.mjs`) checks the JSON before anything renders:
  - every node is inside the canvas;
  - every node has a detail and a permission;
  - every edge end exists;
  - no edge crosses another node.
  - It then renders branded SVG and PNG files with `sharp`.

**Screenshots** (`MSY-DOCS/components/guide-shot.tsx`): the untouched capture plus a separate SVG layer of curved arrows with labels; it opens in a zoom dialog.

**Videos** (`components/walkthrough.tsx`, `scripts/render-walkthroughs.mjs`): real recordings with chapter lists and honesty captions ("No stake, position or chain transaction"), rendered into 1920×1080 branded frames with a labelled zoom.

**Content gate** (`scripts/check-content.mjs`): checks the docs content.

### 1.8 Abu's verdicts on Masayume
- **He was angry that the port drifted from its reference:** "copy something UI end for end, and you failed… even the colors" (MEM-MSY `replicate-references-exactly.md`). The rule that followed: read the reference's source first, and log any deviation for his decision.
- **"Never render an asset as a letter again"**, said three times. Real ETH/BTC marks, and drawn faces for agents (MEM-MSY `fidelity-decisions-2026-09-04.md`).
- **Masayume-era rules:**
  - No bottom sheets; centred modals, and the ticket is the only slide-in.
  - The money pill never hides.
  - The account menu is just Trading account / Wallet / Portfolio / Disconnect.
  - (Same file.)
- **Check every surface at 390 px and 320 px in both themes**, because desktop review hid a phantom 64 px indent (MEM-MSY `verify-at-mobile-width.md`).
- **He rejected a 21st.dev redesign of leverage** and had it reverted (MEM-MSY `redesign-with-21st.md`).
- **He removed six routes himself**, including the marketing boards, waitlist and a creator studio (MEM-MSY `six-routes-removed-2026-09-04.md`).

---

## 2. Agari (Solana devnet): stock Up/Down, plus the "desk" agent

### 2.1 Stack
- Next.js 16.3.4 and React 19.2.8; Tailwind 4.1 plus a large hand-written CSS system (`AGR/web/src/styles/yosuku/part-01…18.css`, `bridge.css`, `tokens.css`); shadcn and Base UI 1.7; motion 12.
- **Charts:** `lightweight-charts` ^5.2.0, plus hand-drawn SVG pieces. Rolling numbers use `@number-flow/react` 0.6.2.
- **Data:** TanStack Query 5.90 behind `useReadingQuery` (`AGR/packages/markets/src/react/useReadingQuery.ts`).
- **Realtime:** one shared SSE `EventSource` per tab on the ops service's `/prices/stream` (`AGR/packages/markets/src/runtime/spot-stream.ts`), with 5 s polling as the fallback.
- **Wallets:** Wallet Standard through `@solana/kit-plugin-wallet` 0.20 and `@solana/react` 8.3, in a custom modal styled like RainbowKit. The owner rejected Privy (MEM-AGR `stocklana-hackathon-project.md`).
- **Fonts:** Sora, Inter, JetBrains Mono and Noto Serif JP (`AGR/web/src/lib/fonts.ts`).

### 2.2 Charts
- **Hero chart:** the same lightweight-charts line as Masayume (`AGR/web/src/features/markets/hero/PriceChart.client.tsx`). The opening print is a price line labelled "opening print", or "prev close" when the market is shut. It is kept in range by `autoscaleInfoProvider`. **The crosshair is still hidden.**
- **Live data:**
  - `hero/useChartSeries.ts` loads from 60 s before the open, then appends SSE ticks. It de-duplicates by second, because lightweight-charts needs strictly increasing times.
  - SSE (`spot-stream.ts`): one stream per tab, opened by the first subscriber, held open 5 s across route changes, closed after 60 s hidden, retried with 5–60 s backoff.
  - **One shared 1-second clock** drives every countdown (`AGR/packages/markets/src/react/tick-clock.ts`).
- **Countdown ring** (`AGR/web/src/components/data/CountdownRing.tsx`):
  - It turns urgent at min(60 s, 40% of the round) (`AGR/packages/core/src/lifecycle/urgency.ts`).
  - "Glow law": only the hero's ring glows, and only while urgent (`hero/CountdownBlock.tsx`).
  - No entries in the last 30 s (`ENTRY_BUFFER_SEC`); the ticket then moves itself to the next round (`ticket/AutoAdvanceNote.tsx`).
- **Card sparkline** (`AGR/web/src/features/markets/lanes/CardSpark.tsx`): coloured by **which side of the strike the price is on now**, not by the line's direction. The comment explains that a green rally line beside a red −$1,419 contradicted itself.
- **Agent-desk charts:**
  - `AGR/web/src/components/ui/desk-kit/AreaChart.client.tsx`: a lightweight-charts area chart with a magnet crosshair, a dashed baseline, and colour by whether the range ended up or down (28% fill fading to transparent).
  - `desk-kit/charts.tsx`: hand-drawn SVG `Donut`, `PartitionBar`, `RadialGauge`, `Sparkline` and `LogoStack`, each with a draw-in animation.
- **Time ranges:**
  - The live hero has none.
  - The closed-market history has range tabs, but **only 1D ever shipped** (`AGR/web/src/features/markets/asset-history/range.ts`).
  - The desk chart has 1D · 1W · All.
- **Colours:**
  - Dark: profit `#34D399`, loss `#FB7185`.
  - Light (cream): `#2E6B4F` and `#C2381F`, because the neon green measured about 1.4:1 contrast on cream (`AGR/web/src/styles/tokens.css` L62–68).
  - Buttons use a 14% wash of the side colour.

### 2.3 Market page and ticket
**Layout.** The same as Masayume, but the ticket on phones is a drawer up to 440 px wide (`ticket/TicketDock.tsx`), opened from big UP/DOWN buttons showing cents (`hero/HeroYesNo.tsx`). Below the hero is a "plain words" board: the same markets as yes/no questions grouped by how soon they close (`word-board/WordMarketBoard.tsx`). Screenshots: `AGR/docs-site/public/captures/markets-1440-dark.png`, `markets-phone-2026-09-23.jpg`.

**Ticket** (`AGR/web/src/features/markets/ticket/Ticket.tsx`):
- Mode, UP/DOWN, an optional "bet against" toggle.
- Amount with **additive +1/+5/+20 chips**; the ¼/½/¾/Max fraction chips were removed.
- Leverage 1×/2×/3×.
- The **Current cost · Return · Max loss** strip plus "62% chance".
- An account gate: Connect, or "Top up to place this" with the faucet inline (`AccountGate.tsx`).
- Public/Private, then a 52 px CTA.
- Pre-open limit orders get a 1¢ price stepper (`PriceControl.tsx`). When the book is thin, "use the depth" offers the amount that can fill. Slippage defaults to 300 bps (`AGR/packages/core/src/market/book-math.ts`).

**The button is the confirmation.**
- When the order can go it reads "Buy UP · $X" with the exact maximum cost.
- When it can't, its label is the named reason, chosen from about 45 kinds (`TicketCta.tsx`, `AGR/web/src/components/states/BlockedButton.tsx`, `AGR/packages/core/src/copy/blockers.ts`).

**After the trade.**
- **The Call:** a share card with a draining countdown bar, "win if it lands", the transaction, and Portfolio / Place another (`ticket/PlacedCall.tsx`, `AGR/web/src/features/share/CallPlacedCard.tsx`).
- **Verdict:** stamped outcomes (`verdict/VerdictCard.tsx`, `VerdictStamp.tsx`).
- **Claim:** `ClaimWinnings.tsx` puts profit first. A loss reads "Not this time" with no false cheer. Unclaimed winnings are paid automatically after 300 s, labelled "Paid automatically".

### 2.4 Markets list and home
- **Cards** in a 4-up grid, 8 to a page (`lanes/MarketCardView.tsx`, `NextWindowRail.tsx`). Each has a logo, ticker, cadence and kind chips, a countdown with a pulsing dot, the question with the line price, the sparkline with its strike, and UP/DOWN in cents from the real book. Prices are blank when unread, **never a fake 50/50**.
- **Filters:** cadence tabs (`LaneTabs.tsx`) and a logo-chip ticker picker whose pin survives reloads (`TickerPicker.tsx`).
- **Live signals:** a marquee (`components/shell/useMarqueeItems.ts`) and a session chip.
- **Closed markets:** never empty; a "schedule a call" path is offered instead.
- **Reels** (`markets/reels/ReelsScreen.tsx`): only the card on screen and its two neighbours mount charts.
- **Phone navigation:** a floating pill dock: Markets · Reels · Games · Portfolio · More.

### 2.5 Agents: Sensei, strategies, and "the desk"
**Sensei.**
- A floating orb that doubles as a countdown ring and pops a teaser three times (`AGR/web/src/features/sensei/SenseiDock.tsx`), opening a drawer (`SenseiDrawer.tsx`).
- Starter chips, and follow-up chips derived from the reply (`copy.ts` `chipsFor`).
- **"Act on it" cards** open the one ticket with the side preselected (`SenseiTradeCards.tsx`).
- The system prompt makes every read a side, one reason and one risk. **THE BRAKE**: a client-side "restless" flag (4 asks in 3 minutes) plus a losing streak tells the model to talk the user down (`prompt.ts`, `useSenseiChat.ts` L9–44).
- It uses `generateText` (no streaming) with a typewriter effect.
- **Voice: NOT FOUND** (searched `web/src` and `mobile/src` for speechSynthesis, SpeechRecognition, getUserMedia and ElevenLabs).

**Strategies.** The same four-step studio, dry read, memory and copy drawer as Masayume. Added: a decision detail with the sections The Window / The read / The gate / Copies placed / Settlement (`AGR/web/src/features/strategies/DecisionDetail.tsx`, `decision-copy.ts`).

**The desk** (`AGR/web/src/features/desk/*`) is Abu's best agent screen. It is a portfolio agent with real money behind it. Screenshots: `AGR/docs-site/public/captures/desk-overview-connected-2026-09-23.jpg`, `desk-activity-connected-…jpg`, `desk-studio-…jpg`, `desk-test-read-…jpg`, `desk-limits-…jpg`.
- **The rule:** "You decide what; the desk decides only when; the program enforces the money limits" (`desk/copy.ts`).
- **Modes:** Practice / Ask me first / On its own.
- **Limits:** sliders, each tagged with who enforces it: "the program enforces this" or "the desk's own code enforces this". Free-text notes "shape when, never how much".
- **Header:** a logo stack of holdings, a PRACTICE chip, and Check now / Share / More.
- **Value card:** total value with 1D/1W/All and "−$0.34 since your money went in".
- **Next check:** a ring ("At the top of the hour, 13:00 · in 17 s · last check 41 min ago"), with one line on what wakes it.
- **Going live:** a "Practice checks 6/6" segmented bar, and **Go live** stays locked until N practice checks are done *and* the owner has opened the record.
- **Needs you:** approvals with Approve/Decline, an expiry and a confidence figure.
- **Tabs:** Overview · Holdings · Activity · Rules.
- **Activity, "The record":**
  - Filter chips with counts (All 12 / Decided not to 11 / Quiet 1) and day headings.
  - Each item is a card such as "DECIDED NOT TO · PRACTICE — Neuralink is 31.5% above its mark. Your ceiling is 10.0%."
  - Records that land within 90 s fold into one check, and runs of quiet checks collapse to "N quiet checks · from–to" (`activity/check-groups.ts`).
- **One page per decision**, in nine sections: The decision / Why it looked / What it saw / The options it weighed / The limits check / The cost / What happened / Proof / How it looks now. Each decision is **graded a day later against the alternative** (`desk/copy-record.ts`).
- **"Check it":** the records are hash-chained on-chain, and this button rebuilds the fingerprint in the browser and compares it with the chain.

### 2.6 Onboarding and trying it without a wallet
- A five-screen tutorial ending on Connect (`AGR/web/src/features/onboarding/steps.ts`).
- **Funding is one signature:** SOL is topped up for fees, test tUSDC is minted, then an 8-second "You're funded" card (`AGR/web/src/features/funding/copy.ts`, `CreditWelcome.tsx`). The faucet gives 100,000 tUSDC a day (`AGR/docs/plan/STATUS.md` L56).
- **Tap-trading:** a session key inside caps, fees sponsored, and a "What you are signing" receipt (`AGR/web/src/features/session/copy.ts`).
- **Without a wallet:** Games → Practice, paper "practice desks", and on native a device-local "Practice wallet" (`AGR/mobile/src/wallet/practice-store.ts`).
- **A pre-created demo account on the web: NOT FOUND** (searched guest, embedded wallet, passkey, privy, burner).

### 2.7 Docs
`AGR/docs-site` (Fumadocs 16.15, deployed to docs.useagari.xyz). It has the same JSON-driven interactive map as Masayume (`components/architecture.tsx` with `lib/architecture.json`, exported by `scripts/export-architecture.mjs`, which **fails if a cited source path doesn't exist**). Also annotated screenshots (`components/guide-capture.tsx`) and chaptered walkthrough videos with honesty notes, e.g. "Buy was not pressed" (`components/connected-walkthrough.tsx`).

### 2.8 Abu's verdicts on Agari
- Desk v1 was "mediocre": text-only cards, no logos, no tabs, no chart (`AGR/docs/plan/stage-22-desk-ux.md` L3). The redesign became the desk described above.
- "you're not making use of the 21st Dev well … you're not searching" (MEM-AGR `21st-catalog-not-generate.md`).
- On justification copy: "who cares about using USDC or not USDC" (`AGR/docs/plan/decisions.md` L1123). Fix the screen; don't explain it.
- On leftovers from the parent project: "I'm seeing BTC — this is a stock project" (`STATUS.md` L262), and "how many more are out there? … do your job" (MEM-AGR `sweep-the-class-not-the-instance.md`).
- "enable everything … I don't want any functionality disabled" (`STATUS.md` L74); "users should be able to come in here and bet" (`STATUS.md` L93).
- **Thin books:** a 1,000 stake was capped at "up to 23" (`STATUS.md` L57). A raw "The contract refused" error appeared on a claim (`STATUS.md` L59).
- **Agents that went quiet looked broken.** Agents resting while markets were closed: "they should be able to trade those" (MEM-AGR `strategies-rest-when-closed.md`). Agents also stalled once unsettled positions filled their open-position cap (MEM-AGR `agents-stopped-trading-0924.md`).
- He rejected a native redesign: "I don't like the new design approach". He wanted the web's phone layout with bottom drawers (MEM-AGR `mobile-is-web-phone-layout.md`).
- Connect opened as a side sheet instead of a centred modal, and he was angry at the drift (MEM-AGR `ui-fidelity-feedback.md`).
- He removed the "Friends" feature and the agent-memory market himself (MEM-AGR `no-friends-no-sealed-memory.md`).

---

## 3. Owarine (Canton/Daml): its own canvas chart, the terminal, and the guest "seat"

### 3.1 Stack
- Next.js 16.3.4 and React 19.2.8; Tailwind 4 over `--ow-*` tokens (`OWR/web/src/styles/owarine.css`); Base UI 1.7, shadcn, **cmdk 1.1.1**, motion 12, number-flow 0.6.
- **Charts:** a **hand-written Canvas 2D engine** for every live chart. lightweight-charts is kept only for the desk's area chart (`OWR/web/src/components/ui/desk-kit/AreaChart.client.tsx`).
- **Data:** TanStack Query 5.90 through `Reading` hooks.
- **Realtime:** one SSE stream per tab, plus polling; a WebSocket only in duel rooms.
- **Identity:** no wallet library. The browser makes a non-extractable WebCrypto Ed25519 "seat" key and keeps it in IndexedDB (`OWR/web/src/providers/wallet/seat-client.ts`).
- **AI:** AI SDK 7 (`OWR/packages/brain/src/model.ts`).
- **Phone:** a separate Expo 57 app.

### 3.2 Charts
**Why lightweight-charts went.** The revamp plan dropped it for the live line. The old series "collapses ticks to whole seconds" (lightweight-charts needs strictly increasing whole-second times), and the line had "no interpolation" (REVAMP `PLAN.md` L31).

**The Window chart** (`OWR/web/src/features/markets/chart/WindowChart.tsx`, `draw.ts`, `model.ts`). Every item below was confirmed in `draw.ts` L3–4, L112–124, L163, L235–254.
- The time axis starts a short lead before the open and ends at the close.
- The opening print is a **dashed "line to beat"** with a tag.
- **Fill and line are green above the line and red below it, split at the line** with a canvas clip.
- A quiet wash covers the time still to run.
- Open and close markers carry labels ("opens / closes / closed").
- The head pulses every 1.6 s and eases toward each tick. Its price pill rolls its digits (`OWR/web/src/features/terminal/chart/canvas-odometer.ts`).
- The y-range eases at 0.08 per sample, so a new high stretches the axis instead of jolting it.
- **Hover:** a crosshair with time, price, and the ± move against the opening print in $ and %.
- A compact 128 px variant sits in the phone ticket drawer.
- It pauses off screen (IntersectionObserver), re-reads colours on theme change, and respects reduced motion.

**The terminal chart** (`OWR/web/src/features/terminal/chart/chart-engine.ts`, `candles.ts`, `LiveChart.tsx`, `chart-style.ts`).
- A 600-sample ring sampled at a fixed 60 Hz.
- Line or candles (1m to 1d), with pan and recentre.
- **Level lines:** entry, line, trail and break-even, each with its own dash.
- A profit band between entry and price, and a PnL pill on the price line.
- The whole chart turns red while the position is losing.
- A reaction overlay (`ui/ReactionOverlay.tsx`).

**Live data.**
- `OWR/packages/markets/src/runtime/spot-stream.ts`: one SSE stream on `/prices/stream`. It lingers 5 s between pages, closes after 60 s hidden, and backs off 5–60 s.
- `runtime/live-series.ts` is seeded from `/prices/recent` (30 min at 1 s, cap 4,000) and **kept outside React**. The canvas reads a snapshot each animation frame, so a tick never re-renders React.

**Countdowns.**
- `OWR/web/src/components/data/CountdownRing.tsx`.
- `features/markets/hero/HeroSettlesIn.tsx`: urgency scales with the round length.
- `features/canton-ux/ticket/QuoteRing.tsx`: a 20 s ring on a held quote.

**Time ranges.** Round-length tabs come from the live rounds (`hero/HeroCadenceTabs.tsx`). History ranges: only 1D works (`features/markets/asset-history/range.ts`).

**Colours** (`OWR/web/src/styles/owarine.css`): Up `#078A2E` (text) / `#19C23E` (line) light, `#3DDC5A` dark; Down `#D21F1F` / `#FF3B30` light, `#FF5A52` dark; break-even `#D99A00`; pink action colour `#FA00FF`.

### 3.3 Market page, ticket and terminal
**`/markets`: "the market is the page."** Question, chart and ticket are one object (`OWR/web/src/features/markets/MarketsScreen.tsx`, `MarketsHero.tsx`, `hero/HeroChart.tsx`).
- From 1024 px the chart is on the left and the ticket on a right rail; **the chart stretches to the ticket's height** (`OWR/web/src/styles/markets-hero.css:296`).
- Below 900 px, UP/DOWN buttons open a right-edge drawer: 440 px, a 300 ms slide, `role="dialog"`, with the compact chart.

**Ticket** (`ticket/Ticket.tsx`):
- Mode, then side, then a bet-against toggle.
- Amount with ¼ · ½ · ¾ · Max (`AmountBlock.tsx`, `QuickChips.tsx`). A chip below the minimum is disabled and says why.
- Leverage.
- **One readout strip for every kind of bet**: Cost · Return · Max loss and "62% chance". It changes its numbers, never its shape (`ReadoutStrip.tsx`).
- "Use depth" when only part of the stake can fill.
- Inline gates (`AccountGate.tsx`).

**Confirm flow.**
- A firm quote is held 20 s with a ring. When it expires the row says "now X¢ (was Y¢)" (`OWR/web/src/features/canton-ux/ticket/HeldPrice.tsx`, `copy.ts`).
- The CTA becomes a fill-pill: price held → sent → confirming → placed (`WriteProgress.tsx`). If the outcome is unknown, it says **"don't place it again"** and that history will show it either way.
- A blocked button carries its reason (`OWR/web/src/components/states/BlockedButton.tsx`).

**After the trade.** The ticket turns into a "Call" card (`ticket/PlacedCall.tsx`).

**Settlement.**
- `verdict/VerdictCard.tsx` with a stamp.
- Claim plates (`claims/*`).
- **A resolution timeline:** the opening print, each oracle quote, the median and spread, then the result or the named void reason (`canton-ux/proof/ResolutionTimeline.tsx`).

**`/trade/[symbol]` terminal** (`OWR/web/src/features/terminal/TerminalScreen.tsx`), modelled on Tradash.
- **Desktop:** the chart, plus a 20 rem rail with equity, an unrealized-PnL card with Close all, positions with share/add/reduce, and UP/DOWN.
- **Phone:** the chart is full-bleed, with chips at the top and a "View position" pill and the buttons at the bottom.
- **UP/DOWN turn into TRAIL/CLOSE** once you hold a position, each showing "pays 1.9×"; when locked they read "Locked — pays at 14:05" (`ui/TradeButtons.tsx`).
- A one-sentence reason why trading is off (`why.ts`).
- **Settings** (`settings.ts`): stake defaults to 5% of available; trail 0.1/0.5/1/2%; requotes inside a chosen bps are auto-accepted; toggles for sounds, haptics and reactions.
- A five-step tour (`ui/sheets/tour-copy.ts`), replays (`replay.ts`) and a share PNG (`share-png.ts`).

### 3.4 Markets list and home
- **Cards:** sparkline with the strike, Up/Down in cents, and a countdown (`OWR/web/src/features/markets/lanes/MarketCardView.tsx`).
- **Lane tabs** (round length × basis), a ticker picker, and a paged four-up grid of 8 (`lanes/CadenceLanes.tsx`).
- **Closed markets show next-round cards instead of a blank** (`lanes/ClosedStocks.tsx`).
- `/reels` mixes live rounds with posts and notable agent decisions (`markets/reels/ReelsScreen.tsx`).
- **⌘K or `/`** opens a palette of every live asset, event and page; the board loads only when it opens (`OWR/web/src/components/shell/app/CommandPalette.tsx`).
- **One navigation source** feeds the rail, the phone dock, ⌘K and More (`components/shell/nav.ts`).

### 3.5 Agents
**Decision engine.**
- The model returns a strict zod verdict `{side: up|down|hold, confidence, why ≤240 chars}`; a parse failure means hold (`OWR/packages/brain/src/agent-decide.ts`).
- A **pure gate** then applies the posture: guarded, balanced or active. Each sets a minimum confidence, a maximum price in cents, a loss-streak breaker with a pause, and a daily loss cap (`OWR/packages/core/src/strategies/agent.ts`).
- It reads once per round, a quarter of the way in.

**`/agents`** (`OWR/web/src/features/strategies/*`):
- Ranked by money entrusted and copy-trades executed, "never win rate".
- Honest tiers in `StrategyCard.tsx`: "Settled" means closed P&L.
- Breathing DiceBear portraits (`AgentPortrait.tsx`).
- A four-step creator with presets: momentum, reversion, an LLM agent with a persona, or mirroring a trader via `?copy=` (`CreatorStudio.tsx`).
- The dry read (`DryReadPanel.tsx`) and a copy or bet-against drawer (`CopyDrawer.tsx`).
- Memory rows that open a full decision: a **centred dialog on desktop, a bottom sheet on phone** (`AgentMemory.tsx`, `DecisionDetail.tsx`).

**Desk** (`OWR/web/src/features/desk/*`): a four-step studio (pick holdings → strictness and limits, each labelled with who enforces it → a test read shown as a step-by-step stream → create practice-first). Also:
- Cockpit gauges and now-vs-target rings (`cockpit/*`).
- An activity timeline with quiet checks folded (`activity/*`).
- `DecisionSaw.tsx`: what it saw, and the chosen option beside the ones it rejected, with reasons.
- `CheckIt.tsx`: browser-side verification of a record's fingerprint.
- `DeskWatcher.tsx`: notifications **only when something happened**.

**Sensei** (`OWR/web/src/features/sensei/*`): a drawer with a pinned strip (price, drift, time left, recent ticks), trade cards that hand off to the ticket, and the Brake (`brake.test.ts`).

**Leaderboard** (`OWR/web/src/features/leaderboard/*`):
- A podium in [2, 1, 3] order (`Banzuke.tsx`).
- A sticky "your rank" bar (`YouBar.tsx`).
- Period and ticker filters, ranked by PnL or ROI.
- A live activity feed, with the scan cached on the server (`board.server.ts`).

**Voice: NOT FOUND** (searched SpeechRecognition, speechSynthesis, whisper, elevenlabs and "voice"; the only audio is synthesized trade sounds in `OWR/web/src/lib/sound/trade.ts`).

### 3.6 Onboarding and trying it without a wallet: closest to "an account is already made for you"
**Guest demo.**
- 10,000 practice credits. Trades fill at the live price and settle on the real result, and open positions survive a reload (`OWR/web/src/features/terminal/mode.ts`).
- **There is no mode picker**: being connected or not decides which account you're in (`mode.ts:137`, `components/shell/app/ModeChip.tsx`).
- **The page colour shows the account**: sky blue for the demo, pink once a real account is attached (`owarine.css` `[data-mode]`).

**"Take a seat"** (`OWR/web/src/lib/seat-lease.server.ts`, `features/canton-ux/seat/*`):
- The device generates a key and signs a lease request.
- The server **hands it a pre-made ledger account from a pool and funds it on the first lease**.
- When the seat is drained and holds nothing, it is recycled, and the next visitor starts empty.
- A one-time 8-second celebration card; later credits arrive as toasts (`features/funding/CreditWelcome.tsx`).
- If the pool is full, a **queue plate** shows a ring countdown and your place in line, with nothing to press (`SeatPlates.tsx`). Idle seats are freed after 900 s.
- **Device link:** a QR plus an 8-character code, approved on the original device (`SeatLinkCard.tsx`).

**Funding.** A short Add funds sheet (`features/funding/AddFunds.tsx`) and a faucet card (`features/markets/faucet/FaucetCard.tsx`).

### 3.7 Docs
Fumadocs 16.15 (`OWR/docs-site`). It has:
- Lazy, theme-aware Mermaid (`components/mermaid.tsx`); seven diagrams were traced against the code (`docs-site/evidence/architecture-review.md`).
- The JSON interactive map (`components/architecture.tsx`, `lib/architecture.json`).
- Annotated screenshots (`components/guide-capture.tsx`) and chaptered videos (`components/walkthrough.tsx`).
- `llms.txt` and `llms-full.txt`.

### 3.8 Abu's verdicts on Owarine
- **Copy and words:**
  - "too much slop text, not supposed to be this long" (`OWR/web/src/features/funding/AddFunds.tsx:24`).
  - "if it's disabled, tell me why" (`OWR/web/src/features/terminal/why.ts:6`).
  - Never call test funds "Live" or real money (`components/shell/app/BalanceChip.tsx:33`).
- **Controls:**
  - "too small to see, be creative"; "make this a dropdown so it doesn't look like slop" (`OWR/web/src/features/status/StatusRows.tsx:45`, `:207`).
  - The four-step stepper inside a pill "sucks" (`canton-ux/ticket/WriteProgress.tsx:67`).
- **Screens:**
  - "it doesn't mean our stocks should be empty", about closed markets (`lanes/ClosedStocks.tsx:17`).
  - "light everywhere, dark is a toggle" (`OWR/web/src/lib/theme.ts:3`).
  - No Paper / Demo / Live picker (REVAMP `INTEGRATION-REVIEW-2026-10-08.md:24`).
  - The rainbow landing was "babyish"; raw JSON and Alice/Bob panels "mean nothing to a user" (REVAMP `STAGES-2026-10-08.md:9-11`).
  - A dead block under the chart; the ⌘K field drew two outlines (REVAMP `STAGES-2026-10-08.md:154`).
- **Process:** an earlier revamp only swapped colours onto the old layout, and was rejected (REVAMP `PLAN.md`).
- **On the Tradash reference:** take "the way the price is moving, the way they design it", but "we are not taking the colors" (REVAMP `TRADASH-FIDELITY.md:3-4`).
- **Design-review defects** (`OWR/docs/evidence/d1-design-review.md`):
  - tooltips opened only on hover (dead on phones);
  - long "why" labels overflowed one-line buttons;
  - muted text was around 2:1 contrast;
  - a security question sat on a success-green plate;
  - several pages had no h1.
- **On timing:** the 1-minute lane was quoted only 29% of each round. Staggered 2-minute series gave 300 of 300 seconds tradable (REVAMP `AVAILABILITY-LATENCY-2026-10-07.md`).
- **Sprawl:** 40+ feature folders, and 39 `/dev` pages that were public in production (REVAMP `STAGES-2026-10-08.md`).

---

## 4. Mitoshi: two variants

**In one line:** TEMPO is almost our product already: minute Windows on crypto, AI agents with a decision log and memory, an agent leaderboard and Sensei. ZEC has no AI; its value is the chart engine, the ticket grammar and the multi-step progress UI.

### 4.1 Stack
- **ZEC:**
  - Next 16.4.2 as a static export; React 19.3.1; Tailwind 4.3.3; motion 14; NumberFlow 0.6.2.
  - **Charts:** a dependency-free canvas engine, `ZEC/packages/chart`, which replaced lightweight-charts 5.2.1 (`ZEC/context/PLAN.md` ~L400, L620).
  - **Data:** TanStack Query 5.104.3.
  - **Realtime:** one WebSocket per venue, fanned out by a Cloudflare Durable Object relay (`ZEC/packages/venues/src/live.ts`, `ZEC/services/web/src/live.ts`).
  - **Wallet:** an in-browser Zcash wallet in a WASM worker (`ZEC/packages/zwallet`), plus viem 2.57 and `@nktkas/hyperliquid` 0.33.
- **TEMPO:**
  - Next 16.3.6 and React 19.2.8 with the React Compiler; Tailwind 4.1 with CVA; Base UI 1.8; motion 13.4; NumberFlow.
  - **Charts:** its own canvas engines (`TEMPO/web/src/features/markets/chart/*`, `TEMPO/web/src/features/terminal/chart/*`).
  - **Data:** TanStack Query 5.90.
  - **Realtime:** one multiplexed SSE stream read over `fetch`, with Last-Event-ID replay (`TEMPO/services/ops/src/http/stream.ts`, `TEMPO/packages/markets/src/runtime/sse.ts`).
  - **Wallet:** wagmi 3.7 with a Tempo passkey (`webAuthn`), injected wallets and WalletConnect (`TEMPO/web/src/providers/wallet/wagmi-config.ts`).
  - **AI:** AI SDK 7. Fumadocs docs; an Expo shell.

### 4.2 Charts
**ZEC: one `MarketChart` class in three modes** (`ZEC/packages/chart/src/engine.ts`, `paint*.ts`).
- **Live:** eased at 60 Hz into a 600-sample ring (about 10 s), with a fading tail, a pulsing head and a price pill.
- **Line:** the history line.
- **Candles:** with volume, pan, zoom and a crosshair with an OHLC readout.
- **Every mode draws position levels:** Entry (solid ink), TP (up colour), SL (down colour), Liq (warning `#F2994A`). This is ready-made for our limit-order manager and liquidation guardian.

**ZEC: other charts.**
- **Polymarket probability chart:** a 0–100% line with 1H/6H/1D/1W/1M/All (default 1W). Each live trade folds into the current time bucket (`ZEC/apps/web/src/features/polymarket/prob-chart.tsx`).
- **Perps:** a Live pill plus the venue's intervals, opening on 1m, a line/candles toggle, and a Connecting/Live/Reconnecting dot (`ZEC/apps/web/src/features/trade/chart-panel.tsx`, `features/perps/interval-switch.tsx`).

**TEMPO: the Window chart** (`TEMPO/web/src/features/markets/chart/WindowChart.tsx`, `draw.ts`, `model.ts`). This is Owarine's chart plus:
- a "now" line;
- a hover readout of "+$x · +y% vs opening print" in the winning side's colour;
- a Price/Depth toggle, with depth as a lazy cumulative book chart (`hero/HeroDepth.tsx`).

**TEMPO: terminal levels.** Entry, line, breakeven, tp, sl, trail, knockout, signed and band, with a PnL band (`TEMPO/web/src/features/terminal/chart/chart-engine.ts`).

**TEMPO: countdown.** A rolling clock that turns vermilion when urgent. It reads "Opens in" before the open, and **a screen reader announces once at one minute left** (`hero/HeroSettlesIn.tsx`).

**Screenshot warning.** In `TEMPO/docs-site/public/captures/terminal-desk-2026-10-13.png` the live line is a near-flat stepped trace over an empty canvas. That is exactly what Abu later banned (§5.8: "open on 1m").

**Colours (both):** up/YES `#34D399` dark, `#2E6B4F` light; down/NO `#FB7185` dark, `#C2381F` light; washes are `color-mix` at 14% (`ZEC/apps/web/src/styles/tokens.css`, `TEMPO/web/src/styles/tokens.generated.css`).

### 4.3 Market page and trade panel
**ZEC Polymarket event** (`ZEC/apps/web/src/features/polymarket/event-view.tsx`, `pm-ticket.tsx`):
- Header: image, title, end date, volume, liquidity.
- The chart card has a rolling "%" chance figure. Below it: the top 4 outcomes with Yes/No cents, an "All N outcomes" sheet with search, the order book, and Rules folded away.
- **The ticket is sticky on the right from 1024 px.** Below that, pinned Yes/No pills open a bottom sheet.
- **Ticket contents:**
  - Buy/Sell and Market/Limit toggles.
  - **A big centred `$` amount** with "$X ready · Max", presets $5/$10/$25/$100, and a phone keypad.
  - A readout row: Cost · To win · Chance.
  - Once the market closes, the CTA becomes "Redeem N winning shares".

**ZEC perps** (`features/trade/terminal.tsx`, `ticket.tsx`, `leverage-sheet.tsx`, `exits-sheet.tsx`):
- The chart is the stage, with big LONG/SHORT pinned at the bottom.
- An amount-first sheet with 25/50/75/Max.
- Leverage opens a sheet: a big number, ±, a slider, presets, Isolated/Cross, and "Liquidation ≈".
- A TP/SL sheet with %-return presets and live PnL.

**ZEC money CTA** (`ZEC/apps/web/src/kit/tx.tsx`):
- **`TxCta` "never looks disabled"**: a blocked action wears its fix ("Fund a private wallet") and does it.
- A phase bar fills ⅓ at signing, ⅔ when sent, full when confirmed.
- `TxSteps` shows a check, a pulse or a hollow ring per step.
- The funding steps have ETA rings, plus refund and failure branches that say what moved (`features/private-wallets/wallet-steps.tsx`).

**TEMPO market page** (`TEMPO/web/src/features/markets/MarketsScreen.tsx`, `hero/*`, `ticket/*`):
- The same "the page is the market" layout as Owarine.
- `HeroQuestion.tsx`: "BTC holds above $X?" with "+$Y above line" or "Needs +$Y for UP".
- `HeroYesNo.tsx`: on phones, UP/DOWN pills with cents stick above the dock. A live note says why a side is empty.
- **Ticket** (`ticket/ComposeBlocks.tsx`, `StatusBlocks.tsx`):
  - Additive +1/+5/+20, with no Max on a thin book.
  - Boost 1×/2×/3×.
  - Cost · Return · Max loss.
  - Signed out, the CTA opens sign-in *for that order*.
- **After a fill:**
  - **"The Call"** card with a share PNG and QR (`calls/CallCard.tsx`).
  - **"Your calls" chips pinned under the hero** (`calls/YourCalls.tsx`).
- **Settlement:**
  - Stamped WON / LOST / VOID, with confetti once on a first win (`verdict/*`).
  - **One-tap batch Collect** (`claims/CollectPlate.tsx`).
  - `/proof/[market]` with signed prints and a timeline (`features/proof/ProofScreen.tsx`).

### 4.4 Markets list and home
**ZEC** (`features/markets/markets-view.tsx`, `features/polymarket/event-card.tsx`):
- **A numbered page:** 01 Predictions is a 1/2/3-column card grid; 02 Perpetuals is table rows (mark, sparkline, change, funding, OI) with a venue switch; then 03 Solana tokens.
- `/predict`: scrolling category pills, a 300 ms debounced search, skeletons shaped like the layout, and empty states.
- No countdowns on the cards.

**TEMPO** (`features/markets/lanes/CadenceLanes.tsx`, `MarketCard.tsx`):
- Lane tabs per cadence, crypto first.
- **Cards, soonest first, 8 per page.** Abu asked for a pager, not endless scroll (`TEMPO/web/src/lib/use-pager.ts:30`).
- **Each card:** the question, the live price vs the line, a spark, a ramp, UP/DOWN cents, a countdown and a Room strip. An empty book reads "NO QUOTES YET".
- The selected card gets an accent ring and flashes when it becomes the hero.
- **Crowd lean:** "62% of size leaning UP" (`features/crowd/copy.ts`).
- **A public "Just settled" feed** (`features/notifications/JustSettled.tsx`).

### 4.5 Agents (TEMPO; ZEC has none)
**Leaderboard** (`TEMPO/web/src/features/agents/AgentsScreen.tsx`, `AgentRow.tsx`; screenshot `TEMPO/docs-site/public/captures/agents-desk-2026-10-13.png`):
- A large "Agent leaderboard" title, then buttons Create an agent → · Copy a strategy → · Your strategies →.
- A stat strip: Agents · Strategies · Copiers · Entrusted.
- Tabs MOST BACKED / P&L.
- **Rows:** a big mono rank, a DiceBear face, the name with a TOP chip, "1 copier · 14 trades", then Entrusted · Net (with "N settled") · Max/trade · Last active.
- Footer: "Testnet money. Strategies can lose. Not advice."

**Agent cockpit `/agents/[id]`** (`AgentProfile.tsx`, `RecordHero.tsx`, `NextDecision.tsx`, `pulse.ts`):
- A record plate: rolling net, a cumulative chart with 1D/1W/All, and win rate · settled · open.
- **A next-decision ring with a real countdown.**
- **The runner's last pass in words**, e.g. "Watching BTC 5m, 3 bps from its trigger", never its log line.
- Tabs: Overview · Decisions · Copies · Identity (an ERC-8004 card, ratings, sealed memory).

**Decision log** (`DecisionTimeline.tsx`, `strategies/DecisionDetail.tsx`):
- Filter chips with counts: All/Called/Held/Failed.
- Day headers; each card reads like "UP · 0.72 → sent UP · 1 filled", with the model's *why* clamped to two lines.
- The detail sheet: Window · Read (model, and whether it was paid via an MPP receipt) · Gate · Trades · Settlement.

**Create flow** (`strategies/CreatorStudio.tsx`, `studio-copy.ts`), in four steps:
1. Identity and approach: momentum, reversion, AI agent, or mirror a wallet, with a free-text Brief.
2. Behavior and limits: per trade, per day, and Guarded/Balanced/Active/Custom.
3. **A test read:** a live dry run (`DryReadPanel.tsx`).
4. Publish: house runner or your own key, a copy fee, and an ERC-8004 identity.
- The draft is saved locally.

**Memory:** a sealed memory, paid per read, behind a lock card (`strategies/MemorySection.tsx`).

**Brain** (`TEMPO/packages/brain/src/agent-decide.ts`): build the prompt, read the model once, then a pure gate checks the verdict against the spec, the record and the spending envelope. **The prompt hash is stored with each decision.**

**Sensei** (`TEMPO/web/src/features/sensei/prompt.ts`, `lean.ts`, `SenseiSheet.tsx`):
- One big "Read BTC 5m" button, with what will be shared stated beside it.
- **The model must start with `LEAN: UP|DOWN|SIT|NONE`.** That line renders as a card (Leans UP / Leans DOWN / Sit this one out) with both sides' prices; tapping a side opens the ticket.
- Follow-up chips, and the Brake.
- It never places trades.

**Voice: NOT FOUND in either repo** (searched speech, whisper, elevenlabs).

### 4.6 Onboarding and trying it without a wallet
**TEMPO.**
- **Signed out you get DEMO:** 10,000 paper dollars kept in the browser. It trades the live book and settles on the real signed close, labelled DEMO (`TEMPO/web/src/features/terminal/demo.ts`, ported from Owarine's `mode.ts`; decision D-223 in `CWF/decisions.md`).
- **The sidebar shows it plainly:** a "DEMO · Paper dollars" ticket at the top and "Demo · paper dollars $10,000.00" with an orange **Sign in** at the bottom (screenshot `TEMPO/docs-site/public/captures/terminal-desk-2026-10-13.png`).
- **Welcome:** five scenes, then Create account (passkey) / I have an account / Look around (`features/welcome/*`).
- **A new passkey account is funded by the server faucet with no second prompt** (`funding/FirstFund.tsx`), then the 8-second "You're funded" modal (`CreditWelcome.tsx`).
- **A one-tap trading-balance session key:**
  - taps of $1/$5/$10, lasting 6 h/24 h/7 d;
  - a **"What you are signing" receipt listing its Scope and what it can Never do** (`TEMPO/web/src/features/session/copy.ts`).
  - This is the template for agent spending limits.

**ZEC.**
- A five-scene story, then Create / Restore / "Look around first" (`ZEC/apps/web/src/features/welcome/copy.ts`).
- **Judges got one shared pre-funded wallet behind a key in the URL fragment** (`ZEC/apps/web/src/features/judge/*`). It recorded **zero orders**: judges never used it (MEM-Z `mitoshi-judge-usage-check.md`).

### 4.7 Docs
- **ZEC** (`ZEC/apps/docs`, Fumadocs 16.17.5, static on Cloudflare):
  - Hand-drawn system maps written as SVG JSX from a small kit (`src/components/diagrams/kit-art.tsx`: Box, Wire, Zone, Pill), with **one wide drawing and one tall drawing for phones**.
  - Mermaid PNGs in light and dark with ImageZoom (`src/components/diagram.tsx`).
  - A headless-Chrome check at 1440 and 375 (`scripts/export-diagrams.mjs`).
- **TEMPO** (`TEMPO/docs-site`, Fumadocs 16.15.4): the JSON interactive map (`components/architecture.tsx`), brand-themed Mermaid, Playwright media capture (`scripts/record-media.mjs`), and dated evidence probes (`evidence/`).

### 4.8 Abu's verdicts on Mitoshi
- **Sensei and onboarding:**
  - "I don't like the way you did the Sensei AI" (`TEMPO/web/src/features/sensei/SenseiSheet.tsx:2`).
  - "the onboarding flow sucks" (`TEMPO/web/src/features/welcome/WelcomeScreen.tsx:2`).
- **Mediocrity and text:**
  - "too much text… a sign of slop" (CWF `decisions.md` D-223).
  - "you don't have to be mediocre" (D-222).
  - "I can't mention them all — you know what mediocre is" (CWF `owner-plan-r6-2026-10-13.md:43`).
  - "you are afraid of revamping this" (MEM-T `redesign-boldly.md`).
  - ZEC screens were "mid" (MEM-Z `mitoshi-ui-fidelity.md`).
- **Layout:**
  - "everything is laying down on each other", about responsiveness (CWF `owarine-plan-r3-2026-10-12.md:4`).
  - "it doesn't make sense that I have to scroll before I see the signing" (MEM-T `no-scroll-to-action.md`).
  - "Move wallet connect to the end — show the product first" (MEM-T `signin-at-the-end.md`).
  - "a user must be able to trade" (`TEMPO/web/src/components/states/BlockedCta.tsx:2`).
  - "it's a mobile app and it has to feel like it" (MEM-T `mobile-must-feel-native.md`).
- **Polish:**
  - "you ain't doing the logos very well", which led to removing the bridge: finish a feature or remove it (MEM-T `finish-or-remove.md`).
  - Passkey errors "look bad" (`TEMPO/web/src/providers/wallet/passkey-errors.ts:1`).
- **What he praised:** "only the trading terminal and the leaderboard are good" (CWF `owarine-plan-r4-2026-10-12.md:4`); on TestFlight, the terminal and Markets (D-232).
- **Agent complaints** (CWF `owner-plan-r6-2026-10-13.md`, points 1 and 9):
  - "14 copies · 0 decisions";
  - "0:00 · Due now" with no real countdown;
  - raw ops text shown in the UI;
  - "Waiting for the opening print" with no countdown.
- **ZEC design rules** (MEM-Z `design-review-less-text-mobile-first.md`):
  - minimal text;
  - a trade never needs a scroll;
  - no sparkle icons;
  - a big centred amount entry;
  - flows stay inside their modal;
  - no duplicate pages;
  - no native `<select>`;
  - long lists collapse.

---

## 5. Kakure (Zcash): the Window terminal, rebuilt

**Two versions.**
- **v1 (17–18 Oct):** pool betting with sealed odds, plus an Expo app (`KKR/apps/mobile`, now paused; `KKR/README.md:321`).
- **v2 (19–22 Oct, the "REVAMP"):** a house-priced Up/Down terminal on Windows from 1 minute to 1 day, ported from Owarine and Mitoshi (their code studies are in `KKR/context/12-reference-products/*-code-study.md`). **On the web, v2 is the product.**

### 5.1 Stack
- **Web:** Next 16.4.2 as a static export; React 19.3.1; Tailwind 4.3.3; motion 14.3.
  - **Charts:** `KKR/packages/chart`, a hand-written Canvas 2D engine with **no dependencies**.
  - **Data:** TanStack Query 5.104 with a persister.
  - **Realtime:** **one WebSocket to a Cloudflare Worker price relay**: a snapshot, then batched ticks, with bars and candles over REST (`KKR/packages/feeds/src/protocol.ts`, `client.ts`).
  - No wallet library.
- **Mobile:** Expo SDK 58 with `@shopify/react-native-skia` 2.14 charts.
- **Tokens:** one `KKR/packages/tokens/tokens.json` file with a contrast check.

### 5.2 Charts
**The Window chart** (`KKR/packages/chart/src/window-chart.ts`, `constants.ts`; used via `KKR/apps/web/src/features/chart/live-window-chart.tsx`):
- The lead before the open is a quarter of the Window, clamped to 5–30 minutes.
- An open marker, a wash over the time left, and the dashed "Line" to beat.
- **Green above the line, red below.**
- An easing y-range, a 1.6 s pulsing head, and an odometer pill.

**The live engine** (`KKR/packages/chart/src/live/chart-engine.ts`, `candle-view.ts`):
- A 60 Hz line of the last ~10 s.
- Entry/Line/Break-even/Trail levels (`LEVEL_STYLE`).
- Candles at 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 12h and 1d (`KKR/packages/feeds/src/protocol.ts:69`). It loads 300 and fetches older history as you pan.
- Pinch and wheel zoom, drag the axis to rescale, a tap-crosshair that snaps with a haptic tick, and double-tap to recentre.
- Line and candles crossfade (`KKR/apps/web/src/features/terminal/ui/chart-controls.tsx`).

**Updates.**
- Ticks go straight into the canvas.
- **React commits at most every 200 ms per symbol** (`COMMIT_MS`, `KKR/apps/web/src/features/terminal/constants.ts`).
- The socket closes while the tab is hidden (`KKR/packages/feeds/src/react.ts`).

**Countdown.** Text on the Window chip, e.g. "trades 0:23", "closes 0:12", "opens 0:41" (`windowStatus` in `features/terminal/format.ts`).

**Colours.** Up `#34D399` / `#2E6B4F`, Down `#FB7185` / `#C2381F`. **A Flat close has no colour of its own and refunds everyone** (`KKR/packages/domain/src/settle.ts:6`).

### 5.3 Market page and bet panel
**Terminal** (`KKR/apps/web/src/features/terminal/terminal-screen.tsx`, `ui/chrome.tsx`):
- **Desktop:** chrome floats over the chart: an asset chip, a Window chip, and a **draggable glass "settings stack"** (Size · Pays · Fees · Trailing). A 20 rem rail holds Markets/History/Settings, equity, Unrealized with Close all, positions, and the buttons.
- **Phone:** the chart is full-bleed, with a "View N positions · +x%" pill and big pinned buttons.
- **Buttons** (`ui/trade-buttons.tsx`): 64 px UP/DOWN, each saying "pays 1.90×", which become TRAIL/CLOSE once you hold a position.
- **Stake:** no amount input on the main screen. It defaults to 5% of balance, rounded to 1-2-5 steps; presets are in the settings sheet (`sheets/settings-sheet.tsx`).
- **Pricing:** the house prices from a public formula, `P(Up)=Φ(ln(S/Line)/σ√τ)` plus a spread. **One tap buys, with no confirm**; a toast goes from "Buying Up…" to "Up BTC bought" (`toasts.tsx`).
- **Exits:** TP/SL in a sheet (`sheets/exit-sheet.tsx`), watched server-side so they "fire with this tab closed".
- **Settlement:** a position shows "Locked · pays at HH:MM", then redeems automatically (`use-upkeep.ts`).
- **Replay sheet:** plays back the price path with the PnL the screen showed, with a scrubber (`sheets/replay-sheet.tsx`).
- **Share:** a PNG card showing return only (`share/card.ts`).
- **Deposit** (`features/wallet/deposit-sheet.tsx`, `pay-qr.tsx`): amount chips; a QR that blurs when the window loses focus; status lines from "Waiting for your payment…" through "Seen on chain · n of m confirmations" to "Deposited".

### 5.4 Markets list
- **A tradable hero** of the shortest Window open right now; the trading part loads after the page (`KKR/apps/web/src/features/markets/window-hero.tsx`, `hero-trade.tsx`).
- **Window-length tabs with live counts**, plus search (`markets-screen.tsx`).
- **Cards** (`window-card.tsx`): coin logo, length, a countdown pill, the live price with "▲ 0.42% above the Line", a 24 h sparkline, and "Up pays 1.9×" and "Down pays 2.1×" pills.
- **Terminal market sheet:** Favourites, All, Hot (biggest movers) and stars (`terminal/sheets/markets-sheet.tsx`).
- A relay health chip (`shell/health-chip.tsx`).

### 5.5 Agents
NOT FOUND (searched agent, LLM, OpenAI, Anthropic, voice, speech across `apps/*` and `packages/*/src`). The nearest things are the server-held exits, a Duel with Elo (`games/duel/*`), and a bets board ranked by right calls (`games/bets/bets-board.tsx`).

### 5.6 Onboarding
- A five-step full-screen tour on the first terminal visit: watch, tap UP/DOWN, PnL, Trail, Close (`terminal/sheets/tutorial.tsx`).
- No-stake play: Practice, Line Rider and Candle Hop (`games/catalog.ts`).
- **No demo account and no funded path.** The faucet links are defined in `KKR/apps/web/src/constants.ts:66-70` but never shown on screen.

### 5.7 Docs
- Fumadocs on a Cloudflare Worker, with **offline search and a service worker** (`KKR/apps/docs/components/offline.tsx`).
- Mermaid blocks become `<Mermaid>` through `remarkMdxMermaid` (`source.config.ts`); four maps are in `content/docs/system-maps.mdx`.
- README diagrams are Mermaid CLI PNGs, light and dark (`KKR/.github/diagrams/README.md`).

**Build gates worth copying:**
- **A route-reachability gate:** the build fails when a route has no place in the navigation (`KKR/apps/web/scripts/reachability.mjs`).
- A JS size budget (`scripts/size.mjs`).

### 5.8 Abu's verdicts on Kakure (MEM-Z)
- "the owarine landing page sucks", while Owarine's terminal itself was rated good (`reference-fidelity-and-21st-browsing.md`).
- "I don't want you to go and be patching", and "MY LAST WARNING", on seeing a terminal with only a daily Window. He wants 5/15/60-minute cadences (`realtime-windows-and-no-patching.md`).
- **Charts must "show the record":** open on 1m history, never a blank live line (`charts-open-on-1m.md`).
- **Tap sounds made it "look like a game"**; the beep was "mediocre" (`no-ui-sounds.md`). This conflicts with TEMPO's iPhone complaint "the sound is not playing at all" (`TEMPO/mobile/src/shell/feedback.ts:1`). Reconciled: haptics on taps, sound only for money events.
- **Judges must be able to try it in about 30 seconds.** Any funding needs his dollar budget first: "The max I can do probably $5 or $10" (`judges-try-in-30-seconds.md`).
- **Liked:** Kakure's "sidebar, loading states and flows", named as a reference for later builds (`mitoshi-ui-fidelity.md`).

---

## 6. What Abu has said across all five

These are his repeated rules, so they are acceptance checks for the new build:

1. **Show the product first; ask for the wallet at the end.** A judge can try it in 30 s (MEM-T `signin-at-the-end.md`, MEM-Z `judges-try-in-30-seconds.md`).
2. **Placing a trade never needs a scroll.** The amount is a big centred number with Max (MEM-T `no-scroll-to-action.md`, MEM-Z `design-review-less-text-mobile-first.md`).
3. **Minimal text.** No explainer paragraphs or justification copy; fold detail behind disclosures (`OWR/web/src/features/funding/AddFunds.tsx:24`, CWF D-223, `AGR/docs/plan/decisions.md` L1123).
4. **A disabled control says why, or carries its fix.** "A user must be able to trade" (`OWR/web/src/features/terminal/why.ts:6`, `TEMPO/web/src/components/states/BlockedCta.tsx:2`, `ZEC/apps/web/src/kit/tx.tsx`).
5. **Never empty.** No empty closed-market lanes, no "0 decisions" agents, no "0:00 · Due now", no "coming soon" capsules. Every countdown is real (OWR `lanes/ClosedStocks.tsx:17`, CWF `owner-plan-r6-2026-10-13.md`, `MSY-DOCS/public/guides/agents.jpg`).
6. **Charts open on history (1m), never a blank live line,** and they have hover (MEM-Z `charts-open-on-1m.md`).
7. **Real logos for every asset and drawn faces for every agent, never a letter** (MEM-MSY `fidelity-decisions-2026-09-04.md`; MEM-T `finish-or-remove.md`).
8. **No mode picker, and test money is never called "Live" or real.** The connection decides which account is shown (REVAMP `INTEGRATION-REVIEW-2026-10-08.md:24`, `OWR/web/src/components/shell/app/BalanceChip.tsx:33`).
9. **Phone first:** check at 390 px and 320 px, and make it feel native (MEM-MSY `verify-at-mobile-width.md`, MEM-T `mobile-must-feel-native.md`). On drawers his rules changed over time: Masayume banned bottom sheets, while Agari, TEMPO and ZEC later wanted bottom drawers for the ticket and Add funds on phones (MEM-AGR `mobile-is-web-phone-layout.md`). Follow the later rule.
10. **Revamp boldly, and finish or remove.** No colour-swap revamps and no half-built features (REVAMP `PLAN.md`, MEM-T `redesign-boldly.md`, `finish-or-remove.md`).
11. **No UI click sounds and no sparkle icons** (MEM-Z `no-ui-sounds.md`, `design-review-less-text-mobile-first.md`). TEMPO's "Automate" nav item used a sparkle icon.
12. **Sweep the class, not the instance.** One complaint means every sibling screen (MEM-AGR `sweep-the-class-not-the-instance.md`). This is already in AGENTS.md as "Fix the pattern everywhere".

---

## 7. Best of the five (analysis, not from the code)

### 7.1 Chart approach
- **For the live YES/NO market chart, rebuild the Window chart as a small canvas engine. Don't use lightweight-charts for the live line.**
  - The Owarine revamp dropped lightweight-charts because its series snapped ticks to whole seconds and the line didn't interpolate, so a minute-long round looked like steps (REVAMP `PLAN.md` L31).
  - The latest and cleanest versions are `OWR/web/src/features/markets/chart/{WindowChart.tsx,draw.ts,model.ts}` (about 830 lines in total), `TEMPO/web/src/features/markets/chart/*` (adds the "now" line, the hover delta and a depth toggle) and `KKR/packages/chart/src/window-chart.ts` (dependency-free).
- **What to keep:**
  - The x-axis runs from a lead before the open to the close.
  - **The strike (opening price) is a dashed "line to beat", with green fill above it and red below**, split with a canvas clip.
  - A wash over the time left, open and close markers, and a "now" line.
  - A pulsing, eased head with a rolling price pill, and a y-range that eases.
  - **A crosshair readout of time, price and "+$x / +y% vs the line"** in the winning side's colour.
  - Ticks kept outside React and drawn each animation frame (`OWR/packages/markets/src/runtime/live-series.ts`); React commits at most every 200 ms (`KKR/apps/web/src/features/terminal/constants.ts`).
- **What to add, from Abu's later rules:**
  - Open on 1m history before the live line takes over.
  - A candles view with intervals (`KKR/packages/chart/src/live/candle-view.ts`).
  - Position levels drawn on the chart: Entry, TP, SL, Liq, Trail and break-even (`ZEC/packages/chart/src/engine.ts`, `OWR/web/src/features/terminal/chart/chart-style.ts`). These levels double as the "watch the agent" view: a DCA or limit agent's orders and a liquidation guardian's trigger appear right on the price.
- **Where lightweight-charts still fits:** the agent and portfolio equity charts. Use an area chart with a magnet crosshair and colour by whether the range ended up or down (`AGR/web/src/components/ui/desk-kit/AreaChart.client.tsx`).
- **Card sparklines:** SVG with the dashed strike in the same scale, **coloured by which side of the strike the price is on now** (`AGR/web/src/features/markets/lanes/CardSpark.tsx` L25–35).
- **Transport:** one SSE stream per tab (from our ops service or Hedera price relay) that lingers 5 s across routes, closes after 60 s hidden, backs off 5–60 s and is seeded from a "recent" endpoint (`OWR/packages/markets/src/runtime/spot-stream.ts`). Kakure's WebSocket relay (`KKR/packages/feeds/src/client.ts`) is the alternative if we need two-way traffic.
- **Clock:** one shared 1-second clock for every countdown (`AGR/packages/markets/src/react/tick-clock.ts`).

### 7.2 Market page layout
Two shapes, and Abu praised both. They should be **one product with two depths**, not two products:

1. **The market page: "the page is the market"** (`OWR/web/src/features/markets/MarketsHero.tsx`, `TEMPO/web/src/features/markets/hero/*`).
   - **Header:** "BTC holds above **$X**?", a "Needs +$Y for YES" or "+$Y above the line" readout, and cadence tabs (1m/5m/15m) beside the asset logo.
   - **Countdown:** a big "Settles in" that turns urgent at min(60 s, 40% of the round) (`AGR/packages/core/src/lifecycle/urgency.ts`), plus a one-time screen-reader announcement.
   - **Desktop:** the chart on the left stretches to the ticket's height; the ticket is a rail on the right from 1024 px.
   - **Phone:** YES/NO pills with prices pinned above the dock open a bottom drawer with a compact 128 px chart.
2. **The terminal** for repeat traders and for watching agents (`OWR/web/src/features/terminal/TerminalScreen.tsx`, `KKR/apps/web/src/features/terminal/terminal-screen.tsx`; screenshot `TEMPO/docs-site/public/captures/terminal-desk-2026-10-13.png`).
   - A full-bleed chart with floating chips and a 20 rem rail (equity, unrealized PnL, positions).
   - 64 px YES/NO buttons that show "pays 1.9×" and become CLOSE/TRAIL once in a position.

**The ticket, in either shape** (`AGR/web/src/features/markets/ticket/*`, `TEMPO/web/src/features/markets/ticket/ComposeBlocks.tsx`):
- **Side, then amount, then readout, then CTA**, never needing a scroll.
- The amount is a big centred number, with additive +1/+5/+20 chips and Max.
- A fixed-shape readout of **Cost · Payout · Max loss · "62% chance"**.
- The CTA either is the exact action ("Buy YES · $5.00") or carries the named reason or fix (`AGR/packages/core/src/copy/blockers.ts`, `ZEC/apps/web/src/kit/tx.tsx`).
- A held quote with a 20 s ring and a "now X¢ (was Y¢)" requote (`OWR/web/src/features/canton-ux/ticket/HeldPrice.tsx`).
- A phase bar (signing → sent → confirmed) that says "don't place it again" if the outcome is unknown (`OWR/web/src/features/canton-ux/ticket/WriteProgress.tsx`).
- **Afterwards:** the ticket becomes "The Call" (a share card with a draining bar); "Your calls" chips pin under the hero; the result comes as a stamped WON/LOST/VOID card; and one-tap batch Collect gathers winnings (`TEMPO/web/src/features/markets/{calls,verdict,claims}/*`).
- **Proof:** a resolution timeline from the opening print to the oracle quotes to the result (`OWR/web/src/features/canton-ux/proof/ResolutionTimeline.tsx`).

### 7.3 The try-without-wallet pattern
Combine Owarine's **seat** with TEMPO's **DEMO**, and keep Agari/TEMPO's funding moment:

1. **First visit: no wall.** The markets are live and tradable with paper money that fills at the live price and settles on the real result. It is labelled plainly, with no mode picker; the account in use is shown by colour and a label (`OWR/web/src/features/terminal/mode.ts`, `TEMPO/web/src/features/terminal/demo.ts`).
2. **The first real action: "you already have an account."**
   - Owarine's seat lease is the closest past pattern (`OWR/web/src/lib/seat-lease.server.ts`, `OWR/web/src/features/canton-ux/seat/*`). The browser makes a non-extractable key, signs one lease request, and gets a pre-made account from a pool, funded on its first lease and recycled when idle and empty. A queue plate shows if the pool is full, and a QR plus code links another device.
   - On Hedera this maps to a pool of pre-created, pre-funded testnet accounts, or accounts created on demand by our operator. Check account creation, key types and fees against `context/01-hedera-platform/` before deciding; that is a build decision, not a finding here.
3. **The funding moment:** one action, gas included, then the 8-second "You're funded" card (`AGR/web/src/features/funding/CreditWelcome.tsx`, `TEMPO/web/src/features/funding/FirstFund.tsx`).
4. **Avoid:** a judge wallet behind a URL key (zero orders, MEM-Z `mitoshi-judge-usage-check.md`); faucet links nobody sees (`KKR/apps/web/src/constants.ts:66-70`); wallet connect before the product.

### 7.4 Agent screens
None of the five had **voice**. It is new ground; plan for it with no past pattern to lean on.

- **Leaderboard:** follow TEMPO's rows (`TEMPO/web/src/features/agents/AgentsScreen.tsx`, `AgentRow.tsx`):
  - rank, a drawn face, name and TOP chip, copiers and trades, Entrusted · Net · Max per trade · Last active;
  - MOST BACKED / P&L tabs;
  - Owarine's [2, 1, 3] podium and sticky "your rank" bar (`OWR/web/src/features/leaderboard/Banzuke.tsx`, `YouBar.tsx`).
  - Rank on money and settled P&L, never win rate alone.
  - **Seed it with real house agents trading on testnet, so it is never "0 agents".**
- **Agent cockpit:** follow the Agari desk (screenshot `AGR/docs-site/public/captures/desk-overview-connected-2026-09-23.jpg`) and TEMPO's profile:
  - a value chart with 1D/1W/All;
  - **a next-decision ring with a real countdown**;
  - **the runner's last pass in words**, e.g. "Watching BTC 5m, 3 bps from its trigger" (`TEMPO/web/src/features/agents/pulse.ts`);
  - Practice / Ask me first / On its own modes;
  - "Needs you" approvals;
  - **practice checks unlocking Go live** (`AGR/web/src/features/desk/copy.ts`);
  - Overview · Activity · Rules · Identity tabs.
- **Decision log, the "watch" screen:**
  - filter chips with counts (All / Called / Held / Failed), day headings, and quiet checks folded together (`AGR/web/src/features/desk/activity/check-groups.ts`);
  - cards reading "UP · 0.72 → sent UP · 1 filled" with the *why* in two lines;
  - one page per decision: what it saw, the options weighed and rejected, the limits check, cost, outcome, proof, and **a next-day grade against the alternative** (`AGR/web/src/features/desk/copy-record.ts`, `OWR/web/src/features/desk/DecisionSaw.tsx`).
- **Memory:** "the last rounds it read, in its own words, with the gate's ruling on each" (`MSY/web/src/features/strategies/AgentMemory.tsx`).
- **Create flow:** four steps: approach and persona → limits, each tagged with *who enforces it* → **a test read on a live market, where nothing is sent** → publish (`TEMPO/web/src/features/strategies/CreatorStudio.tsx`, `DryReadPanel.tsx`). Save the draft locally.
- **Decision pipeline:** the model returns a strict verdict `{side, confidence, why}`, and a pure deterministic gate applies posture, loss-streak breaker, daily cap and spending envelope (`OWR/packages/brain/src/agent-decide.ts`, `OWR/packages/core/src/strategies/agent.ts`). Store the prompt hash (TEMPO).
- **Proof on Hedera:** Agari's and Owarine's "Check it" rebuilt a record's fingerprint in the browser and compared it with the chain (`OWR/web/src/features/desk/CheckIt.tsx`). On Hedera that record could go to a consensus topic. This is a build idea to verify, not a finding.
- **Spending limits:** TEMPO's session receipt, "What you are signing", with its Scope and what it can **Never** do (`TEMPO/web/src/features/session/copy.ts`). This is the right screen for granting a DCA, limit-order or liquidation agent its permissions.
- **Talking to it:** TEMPO's protocol is the output contract for the voice agent:
  - the reply starts with `LEAN: UP|DOWN|SIT`, rendered as a card with tappable sides;
  - follow-up chips;
  - "act on it" hands off to the one ticket rather than placing trades from chat;
  - **the Brake**: 4 asks in 3 minutes plus a losing streak means talk the user down.
  - Sources: `TEMPO/web/src/features/sensei/{prompt.ts,lean.ts}`, `AGR/web/src/features/sensei/useSenseiChat.ts`.
  - Abu disliked TEMPO's Sensei sheet itself (`SenseiSheet.tsx:2`), so take the protocol, not the sheet.
- **Notify only when something happened** (`OWR/web/src/features/desk/DeskWatcher.tsx`).

### 7.5 The ideas worth taking

| # | Idea | Source |
|---|---|---|
| 1 | Canvas Window chart: dashed strike, green above and red below, time-left wash, eased pulsing head with an odometer pill, hover delta vs the strike; opens on 1m history | `OWR/web/src/features/markets/chart/*`, `TEMPO/web/src/features/markets/chart/*`, `KKR/packages/chart/src/window-chart.ts` |
| 2 | Position and agent levels drawn on the chart (Entry/TP/SL/Liq/Trail/break-even), with a PnL band | `ZEC/packages/chart/src/engine.ts`, `OWR/web/src/features/terminal/chart/chart-engine.ts` |
| 3 | Question header "BTC holds above $X?" + "Needs +$Y for YES" + an urgent countdown | `TEMPO/web/src/features/markets/hero/HeroQuestion.tsx`, `AGR/packages/core/src/lifecycle/urgency.ts` |
| 4 | Fixed-shape ticket: big amount, additive chips, Cost · Payout · Max loss · chance, and a CTA that is the action or its named reason or fix | `AGR/web/src/features/markets/ticket/ReadoutStrip.tsx`, `AGR/packages/core/src/copy/blockers.ts`, `ZEC/apps/web/src/kit/tx.tsx` |
| 5 | Held quote with a ring and requote text; phase-bar write progress with "don't place it again" | `OWR/web/src/features/canton-ux/ticket/{HeldPrice,WriteProgress}.tsx` |
| 6 | After the trade: The Call card → "Your calls" chips → stamped verdict → batch Collect → resolution timeline | `TEMPO/web/src/features/markets/{calls,verdict,claims}/*`, `OWR/web/src/features/canton-ux/proof/ResolutionTimeline.tsx` |
| 7 | Terminal: full-bleed chart, positions rail, YES/NO showing "pays 1.9×" that become CLOSE/TRAIL, one-sentence disabled reason, Replay with a scrubber | `OWR/web/src/features/terminal/*`, `KKR/apps/web/src/features/terminal/sheets/replay-sheet.tsx` |
| 8 | Markets list: a tradable hero; cadence tabs with live counts; cards with % from the strike, payout pills and a side-coloured spark; 8-a-page pager; never-empty lanes | `KKR/apps/web/src/features/markets/{markets-screen,window-card,window-hero}.tsx`, `OWR/web/src/features/markets/lanes/*` |
| 9 | Try without a wallet: live-price paper trading with no mode picker, then a pooled "seat" account funded on first use, then a "You're funded" moment | `OWR/web/src/features/terminal/mode.ts`, `OWR/web/src/lib/seat-lease.server.ts`, `TEMPO/web/src/features/funding/FirstFund.tsx` |
| 10 | Agent cockpit: next-decision ring, runner state in words, practice checks gating Go live, Ask-me-first approvals | `AGR/web/src/features/desk/*`, `TEMPO/web/src/features/agents/{AgentProfile,NextDecision,pulse}.*` |
| 11 | Decision log: filter chips, day groups, folded quiet checks; a nine-section decision page with a next-day grade; in-browser "Check it" | `AGR/web/src/features/desk/{activity/check-groups.ts,copy-record.ts}`, `OWR/web/src/features/desk/{DecisionSaw,CheckIt}.tsx` |
| 12 | Agent creation with a live test read, limits labelled with who enforces them, and a model verdict → deterministic gate pipeline | `TEMPO/web/src/features/strategies/{CreatorStudio,DryReadPanel}.tsx`, `OWR/packages/brain/src/agent-decide.ts`, `OWR/packages/core/src/strategies/agent.ts` |
| 13 | Spending-permission receipt ("What you are signing / Never") as the grant screen for DeFi agents | `TEMPO/web/src/features/session/copy.ts`, `MSY/web/src/features/session/CapabilityReceipt.tsx` |
| 14 | Assistant output contract: a `LEAN:` card, chips, hand-off to the one ticket, and the Brake against tilt | `TEMPO/web/src/features/sensei/{prompt.ts,lean.ts}`, `AGR/web/src/features/sensei/*` |
| 15 | Agent leaderboard rows with drawn faces, MOST BACKED / P&L, a podium, a sticky "you" bar, seeded with live house agents | `TEMPO/web/src/features/agents/AgentRow.tsx`, `OWR/web/src/features/leaderboard/{Banzuke,YouBar}.tsx`, `MSY/web/src/features/strategies/AgentPortrait.tsx` |
| + | Docs: a JSON interactive system map (wide map plus a phone "walk the arrows" mode, permission per node, a validated export to SVG) and annotated real screenshots | `MSY-DOCS/components/architecture.tsx`, `MSY-DOCS/lib/diagrams.json`, `MSY-DOCS/scripts/export-diagrams.mjs`, `MSY-DOCS/components/guide-shot.tsx` |
| + | Product gates: ⌘K palette and one navigation source; a build gate that fails on unreachable routes; a `/demo` page for judges with video, transcript and transaction proofs | `OWR/web/src/components/shell/{app/CommandPalette.tsx,nav.ts}`, `KKR/apps/web/scripts/reachability.mjs`, `MSY/web/src/features/demo/*` |

### 7.6 What to avoid
- **lightweight-charts for the live line** (it snaps ticks to whole seconds). **Live charts that open blank.** **A hidden crosshair** (Masayume and Agari). **Range tabs that don't work** (only 1D shipped in Agari and Owarine).
- **Empty states a judge will see:** 0-agent leaderboards and "coming soon" capsules (Masayume), "14 copies · 0 decisions", fake "0:00" timers, empty closed lanes, empty books at open shown as 50/50.
- **Copy and controls:**
  - paragraphs of explanation and justification;
  - developer output in the UI (raw JSON, runner log lines, "The contract refused");
  - hover-only tooltips;
  - one-line buttons whose reasons overflow;
  - muted text near 2:1 contrast.
- **Modes and money:** a demo/live mode picker; calling testnet money "Live"; a judge wallet behind a URL key; unseen faucet links.
- **Process:** colour-swap "revamps"; route sprawl (40+ routes, public `/dev` pages); half-finished features (finish or remove); letters instead of logos or faces; UI click sounds; sparkle icons.
- **Agents that stop silently.** Always show why an agent didn't trade (closed market, open-position cap, below the trade cost, brain off).
- **Reference product names and "Ported from …" comments.** All five repos contain them; none may reach our shipped files.

### 7.7 Files to open first
1. `OWR/web/src/features/markets/chart/draw.ts` and `model.ts`: the Window chart.
2. `KKR/packages/chart/src/live/chart-engine.ts` and `ZEC/packages/chart/src/engine.ts`: the live and candle engines with levels.
3. `OWR/packages/markets/src/runtime/{spot-stream,live-series}.ts`: the SSE stream with ticks kept outside React.
4. `AGR/web/src/features/markets/ticket/Ticket.tsx`, `ReadoutStrip.tsx` and `AGR/packages/core/src/copy/blockers.ts`: the ticket.
5. `OWR/web/src/features/terminal/TerminalScreen.tsx`, `ui/TradeButtons.tsx` and `why.ts`: the terminal.
6. `OWR/web/src/features/terminal/mode.ts` and `OWR/web/src/lib/seat-lease.server.ts`: demo mode and the seat account.
7. `AGR/web/src/features/desk/copy.ts`, `copy-record.ts` and `activity/check-groups.ts`, plus the `desk-*.jpg` captures in `AGR/docs-site/public/captures/`: the agent cockpit and record.
8. `TEMPO/web/src/features/agents/{AgentsScreen,AgentProfile,DecisionTimeline}.tsx` and `TEMPO/web/src/features/strategies/{CreatorStudio,DryReadPanel}.tsx`: the leaderboard, cockpit, log and create flow.
9. `TEMPO/web/src/features/sensei/{prompt.ts,lean.ts}` and `TEMPO/web/src/features/session/copy.ts`: the assistant contract and the permission receipt.
10. `MSY-DOCS/components/architecture.tsx` and `lib/diagrams.json`: the interactive system map.
