# S02 Trading screens (Markets, Series, ticket, review, Your calls, Proof, Portfolio): ui-critic review, round 1

**Date:** 5 Dec 2026.

**Screenshots read, at full size (97 of the 130 in `shots/S02-markets-r1/`, which covers every state at every width and theme at least once). Phone shots over 3,000 px tall were judged for layout only.**

- **1440 light:** `home-visitor`, `series-visitor`, `series-visitor-ticket-under|over|max|1`, `home`, `series`, `series-ticket-under|over|max`, `series-hbar`, `series-btc15`, `portfolio`, `calls`, `activity`.
- **1440 dark:** `home-visitor`, `series-visitor`, `series-visitor-ticket-under`, `home`, `series`, `series-ticket-max`, `series-hbar`, `series-btc15`, `portfolio`, `calls`, `activity`, and all five `series-tabs-*`.
- **1024 light:** `home-visitor`, `series-visitor`, `home`, `series`, `series-ticket-over`, `series-hbar`, `series-btc15`, `portfolio`, `calls`, `activity`.
- **1024 dark:** `home-visitor`, `home`, `series`, `series-ticket-1`, `series-visitor-ticket-max`, `series-hbar`, `series-btc15`, `portfolio`, `calls`, `activity`.
- **390 light:** `home-visitor`, `home`, `series-visitor`, `series`, `series-ticket-under|over|max|1`, `series-visitor-ticket-under|over|max`, `series-hbar`, `portfolio`, `calls`, `series-tabs`, `series-tabs-tab-activity|about`, `series-tabs-past-proof`.
- **390 dark:** `home`, `home-visitor`, `series`, `series-ticket-over|max`, `series-visitor-ticket-1`, `series-btc15`, `portfolio`, `activity`.
- **`x-*`:** all eighteen.

**Not opened (the same state as a shot above, at the same width and theme):**
- `series-ticket-1-1440-light`;
- `series-visitor-ticket-over|max|1-1440-dark`, `series-ticket-under|over|1-1440-dark`;
- the remaining `*-ticket-*` at 1024, `series-visitor-1024-dark`;
- `series-visitor-ticket-1`, `series-btc15`, `activity`, `series-tabs-tab-past` at 390 light;
- `series-visitor`, `series-visitor-ticket-under|over|max`, `series-ticket-under|1`, `series-hbar`, `calls` at 390 dark.

**Earlier shots read for the states a hold can't re-shoot:**
- `S02-call-v2/`: `next-1-review`, `live-2-in-flight`, `live-3-placed`, `live-4-ended`, `call-live.log`;
- `S02-calls/`: `01-connected`, `calls-1-chips`, `sell-1-review`, `calls-4-result`, `proof-1-sheet`.

The text of each page comes from `states.log`.

**Code read:**
- `apps/web/src/markets/`: `ticket.tsx`, `ticket-model.ts`, `use-ticket.ts`, `use-fix.ts`, `review-call.tsx` (hold, closed, moved), `series-board.tsx`, `series-history.tsx`, `proof-sheet.tsx`, `verify-round.ts`, `window-chart.tsx` (head pill, visibility), `markets-board.tsx`, `use-board.ts`, `stop-copy.ts`, `needs-you-strip.tsx`, `needs-you.ts`, `position-model.ts`, `your-calls.tsx`, `latest-calls.tsx`, `chart-faces.ts`, `format.ts`;
- `apps/web/src/portfolio/`: `calls-list.tsx` (row grid), `activity-list.tsx`, `overview.tsx`;
- `flow/use-money-action.ts` (`useActivityPages`);
- `kit/segmented.tsx`;
- `apps/worker/src/archiver/archive.ts`;
- `copy/web.ts`: `MARKETS`, `SERIES`, `PROOF`, `REVIEW`, `SELL`, `CALLS`, `NEEDS`, `TICKET`, `PORTFOLIO`, `ACTIVITY`.

**Judged against:**
- `acceptance/S02.md`: l.33, 35, 37, 39, 41 and 47, checks #3, #9, #10 and #13, and Decisions 1–6;
- `surfaces/web.md`: §Markets, §Series, §Ticket, §Review, §Proof, §Portfolio;
- `flows/trade.md`;
- `look.md`, `design/DESIGN.md` and `components.md`;
- the rubric.

`context/design/` has no reference images for these screens. The references are the ones `look.md` and `components.md` name: Uniswap's token page for the Series page, its swap form and review for the ticket, and the owner's Window chart.

**As the brief says:**
- **The House is holding.** That is judged as the state `house-holding`.
- **Next.js dev tools are ignored:** the "N" button and the "Cache disabled" pill.
- **The sticky nav mid-page** in full-page shots is the capture, not the product.
- **Since `733e7df`:** a hold is said once, in the hero, and each card reads "Not taking calls · see above". Latest calls rows wrap between parts. Both are confirmed in the shots (see the Markets rows below).

## Findings, high first

### High

1. **FAIL · high · Must-haves ("can't" says why) / Functionality / l.35**
   - **Seen in:** `series-390-light.png`, `series-visitor-390-light.png`, `series-hbar-390-light.png`, `series-390-dark.png`, `series-btc15-390-dark.png`, `series-tabs-390-light.png`, every `x-*-series-390-dark.png`.
   - **Problem:** during the hold, the phone's bottom bar still offers **Call Up 53¢ / Call Down 53¢** in full green and red. Meanwhile Markets says "Not taking calls" and the desktop ticket says "Calls paused".
   - **Cause:** the bar never reads `stop` (`series-board.tsx:177–198`). The same goes for an oracle pause and for the ten seconds when both lanes are closed.
   - **Result:** on phones, the page's main action invites a call that can't be made. The reason appears only after the tap, three lines down, under the sheet's fold (#5).
   - **Fix:** drive the bar from `blocked(...)`. While a stop holds the series, show its one line and its fix there ("Not taking calls · See why"), or mute both buttons and open the sheet with the stop on top.

2. **FAIL · high · Craft (overflow, overlap) / l.39**
   - **Seen in:** `x-rare-series-390-dark.png`.
   - **The page overflows:** at 390, "Your calls" makes the page 430 px wide. The full-page shot is 430 px across. The row "Collect $0.57 · Collect to another address · Proof" runs off the right edge.
   - **Text squeezes to a word per line:**
     - The won-unpaid chip squeezes its text column to a word per line ("$0.57 / to / collect / Up / won / · / $1,312.13 / at / 18:20:00"), and the pink **Collect $0.57** sits on top of "to collect".
     - The voided chip wraps the same way ("voided / · the / refund / of / $0.30 …").
   - **Cause:** the action cluster is `shrink-0` with max-content width (`your-calls.tsx:284`).
   - **Fix:** under 640 px, put the actions on their own full-width row (`basis-full`, no `shrink-0`, allowed to wrap). The text then keeps the row's width.

3. **FAIL · high · Functionality / #13 / Banned default "Too much text"**
   - **Seen in:** `series-tabs-past-proof-1440-dark.png`, `series-tabs-past-proof-390-light.png`.
   - **The sheet contradicts the table and itself:** the Proof sheet of a "No calls · price feed only" round contradicts the table:
     - The table says **Up won**. The sheet says **Result · Waiting**, because `judged()` finds no chain or archive record (`proof-sheet.tsx:122–136`).
     - "Only Kakehiki's price feed has this second: no signed proof was kept, so there is nothing to verify." appears twice, once in each price card.
     - "Settle transaction" then says "the result follows from the two signed prices", which are the prices it has just called unsigned.
   - **Verify is wrong in code:** a large **Verify** button sits under "nothing to verify". In code, `verifyRound` returns no checks for such a round. `VerifyBlock` then treats `done.length > 0 && …` as false and shows a red **✗ "Doesn't match Hedera"** with an empty list (`verify-round.ts:85–114`, `proof-sheet.tsx:248`). Today that is every row in every series' Past rounds.
   - **Fix:**
     - Give the sheet the table's result.
     - Say once, under Result, "Price feed only · no signed proof was kept for these seconds".
     - Drop the line from both price cards.
     - Correct the Settle line.
     - Hide or disable Verify when there is nothing to check.
     - Never show "Doesn't match" for zero checks.

4. **FAIL · high · #13 / l.41 (R27)**
   - **Seen in:** `series-tabs-tab-past-1440-dark.png`, `series-visitor-390-light.png`, `series-390-dark.png`, `series-btc15-390-dark.png`, and the earlier `S02-calls/proof-1-sheet.png`.
   - **Problem:** no round in these shots has an archived proof.
     - All 20 rows of every series read "No calls · price feed only". "No calls · from the archived proof" never appears.
     - Both proofs opened say "Archived proof · Not kept".
     - Even the settled 17:40 round in the earlier run says "Archived proof · Not recorded".
   - **Expectation:** the archiver keeps every boundary's first signed observation whether or not anyone traded (`archive.ts:23–29`). So a quiet round should verify from its archived proof (#13), and here none can.
   - **Fix:** check that the archiver writes `boundary_proofs` to the database this app reads. It may be running only on the deployed worker, not against the local dev database. Then shoot again:
     - a quiet round showing "from the archived proof", with Verify ✓;
     - a settled round showing its archived proof, its Supra round and Verify ✓.
   - **Note:** if the deployed app already shows these, this becomes the walk's evidence.

### Medium

5. **FAIL · medium · l.35 ("fits one 390×700 screen")**
   - **Seen in:** `series-ticket-under|over|max|1-390-light.png`, `series-ticket-over-390-dark.png`, `series-visitor-ticket-*-390-*.png`.
   - **Problem:** the phone sheet doesn't fit 390×844, let alone 390×700.
     - The main button sits at y ≈ 735–790.
     - The stop line, See why and the house line fall below the bottom edge.
     - On a 700-tall screen the button itself is off-screen.
   - **Fix:**
     - Shorten the sheet: chart 96 px, or none when the viewport is under about 760 px tall.
     - Move the stop line to the top of the ticket (#16).
     - Fold the "53¢ · pays 1.90× · 50% chance" row into the side buttons, which already carry price and pays.
   - **Check:** at 390×700 once it fits.

6. **FAIL · medium · Craft (contrast, dark)**
   - **Seen in:** `series-ticket-over-390-dark.png`, `series-ticket-max-390-dark.png`, `series-visitor-ticket-1-390-dark.png` (chosen Up), and every 390 dark series shot (bottom bar).
   - **Problem:** in dark mode, labels on the filled side colours fail contrast:
     - White on `success` #21c95e measures about **2.2:1**. That is "Up 53¢" on the chosen side and the bar's "Call Up 53¢".
     - White on `critical` #ff593c measures about **3.1:1**. That is "Call Down 53¢".
     - Both labels are 16–18 px at weight 535, so they need 4.5:1. The 12 px "pays 1.90×" at 80 % opacity is lower still.
     - In light mode both pass (4.6:1 and 4.9:1).
   - **Fix:** in dark mode, use `#131313` labels on the filled Up and Down (about 9:1 and 6:1), or darker fills for the filled state only.

7. **FAIL · medium · Functionality (a fix that doesn't fix) / Decision 1**
   - **Seen in:** `series-ticket-max-*-1440-*`, `series-ticket-over-390-light.png`, `series-ticket-1-390-light.png`.
   - **Problem:** Max sets **$0.58**, while the check says "The most per trade is **$0.59** on Testnet · **Use $0.59**". With no side chosen, `room` is null and the balance is $4.36, so Max floors the per-trade cap. The cap is therefore under $0.59.
   - **Cause:** the condition's copy and its fix use `formatUsdc`, which rounds (`ticket-model.ts:61, 76–77`). So "Use $0.59" sets an amount still over the cap and the same error returns.
   - **Fix:** format every limit in conditions and fix arguments with `centsDown`, as Max does. `house-side-full` and `balance-short` have the same issue.

8. **FAIL · medium · l.41 / Decision 2**
   - **Seen in:** `x-error-series-390-dark.png`, at 22:25:08.
   - **Problem:** eight seconds after the boundary, the strip says "Waiting for the 22:25:00 price", while the Past rounds' first row says **No price**, the stamp for a round that will never have one. Thirteen seconds later it reads "Up won" (`x-history-error-series-390-dark.png`).
   - **Cause:** `roundResult` returns `none` for an untraded round with no close yet (`series-history.tsx:31–38`).
   - **Fix:** a round inside its closing window (ended less than about 2 minutes ago) with no close reads **Waiting**.

9. **FAIL · medium · #9 / l.47 / Must-haves (partial state)**
   - **Seen in:** `activity-*` at every width and theme; Recent activity in `portfolio-*`.
   - **Problem:** Activity says "Nothing yet · What you send, allow and call shows here, with its HashScan link". Recent activity says the same. Yet Calls lists 40+ calls by this account, with wins paid, refunds and a sale.
   - **Cause:** Activity reads only actions started in this app (`useActivityPages`). Calls and payments that reached the account on chain never appear. #9 asks for a row for every terminal state.
   - **Fix:** project the account's chain calls and payments into Activity, each with its HashScan link. Calls already reads them. Until then, the empty state must not claim that calls show there.

10. **FAIL · medium · Craft / l.47**
    - **Seen in:** `x-rare-calls-390-dark.png`.
    - **Problem:** on Portfolio's Calls at 390, the rare rows squeeze "Where it stands" to a word or two per line ("Payment / waiting · / your / account / doesn't / accept / USDC / yet").
    - **Cause:** the action column is `auto` and holds two buttons side by side (`calls-list.tsx:305, 348`).
    - **Also affected:** the Needs-you rows above, where "Paid in one transaction, straight to your wallet" runs to five lines.
    - **Fix:** under 640 px, give the actions their own row (`col-span-2`). Do the same in the strip.

11. **FAIL · medium · Functionality / too much words for nothing**
    - **Seen in:** every `home*` shot.
    - **Problem:** under the hero and under each of the six cards, the lane line reads "For the 22:25 round · live entries open on request", or "… live entries closed" in the last minute (`home-1024-dark.png`).
      - Its two halves are about different rounds: the next one, and the live one.
      - "On request" is unexplained.
      - During the hold it sits under "Not taking calls · see above", talking about buying when nothing can be bought.
    - **Fix:**
      - Hide the lane line while a stop holds the series.
      - Otherwise say it in one plain clause, for example "Next round 22:25 · live calls open when someone asks".

12. **FAIL · medium · Craft (one price, two values) / #10**
    - **Problem:** the header's live price and the chart's head pill disagree on the same card.

      | Shot | Header | Pill |
      |---|---|---|
      | `home-visitor-390-dark.png` | $43,471.96 | $43,491.44 |
      | `series-tabs-tab-activity-390-light.png` | $43,494.53 | $43,492.37 |
      | `series-1024-dark.png` | $1,331.46 | $1,331.41 |
      | `series-1440-light.png` | $1,328.81 | $1,328.80 |

    - **Cause:** the pill eases 25 % per frame toward the newest stream point (`window-chart.tsx:391–398`), while the header shows the React-committed tick.
    - **Fix:** feed both from the same tick, and let the pill settle exactly on it (snap once within a cent).

13. **FAIL · medium · Craft (contrast, carried)**
    - **Seen in:** every shot: Get started, Collect, Collect all, Get my stake back.
    - **Problem:** white on `#ff37c7` is 3.2:1.
    - **Status:** carried from the shell review #5. It waits on Abu (DESIGN.md, "Proposed changes").

### Low

14. **FAIL · low · #10 (stale data)**
    - **Seen in:** `x-stale-home-1440-light.png`, `x-stale-home-390-dark.png`.
    - **What happens:**
      - With the stream cut for 75 s, the banner reads "Not updating · last price **16 s** ago". The board's refetch seeded a newer point, so the banner says "not updating" next to a 16-second age.
      - Before the minute passes, no number shows its age.
      - The hero keeps its green "Live".
    - **Fix:**
      - Show the age next to the live price once it is older than its refresh (for example "12 s ago").
      - Take the banner's age from the stream's last message.

15. **FAIL · low · Must-haves (waiting item on top)**
    - **Seen in:** `x-stale-home-1440-light.png`, `x-stale-home-390-dark.png`.
    - **Problem:** the first-run tour card covers the "Not updating" banner. At 1440 only "Retry" shows. At 390 the banner is hidden entirely.
    - **Fix:** step the tour aside while the banner is up, or open the banner below the card's footprint.

16. **FAIL · low · Consistency with intent (`ticket-model.ts:154`: "say so before anyone picks a side")**
    - **Seen in:** every ticket shot.
    - **Problem:** the series-wide stop is said under the main button, after side and amount, while Up and Down stay fully tinted.
    - **Visitors:** they get the large pink Get started first, which leads to a ticket that reads Calls paused.
    - **Fix:** put the stop line, with See why, directly under the round switcher, and mute the side buttons while it holds. #5 benefits too.

17. **FAIL · low · l.35 ("checked as you type")**
    - **Seen in:** `series-ticket-under|over-1440-*.png`, `series-visitor-ticket-under|over-1440-*.png`.
    - **Problem:** with no side chosen, $0.10 and $90 show no line. `amountCheck` runs only once a side is picked (`use-ticket.ts:151`), but `below-min` and `over-per-trade` don't depend on the side.
    - **Fix:** run those two checks without a side.

18. **FAIL · low · l.35 (house line)**
    - **Seen in:** every ticket shot with no side.
    - **Problem:** with no side chosen, the house line is a lone centred "Limits" link.
    - **Fix:** show both sides' room ("House can take $0.61 Up · $0.58 Down · Limits").

19. **FAIL · low · Craft**
    - **Seen in:** `*-ticket-under-*`, `*-ticket-max-*`.
    - **Problem:** the amount reads "$ 0.1" and "$ 0.58" with a gap, but "$90" and "$1" without one.
    - **Cause:** the input's width counts "." as a full `ch`.
    - **Fix:** size the input to the measured text, or count the point as about 0.3 ch.

20. **FAIL · low · trade.md ("Settled: Stamp … with Proof") / Must-haves (next action)**
    - **Seen in:** all series shots.
    - **Problem:** the "Last round" strip has no Proof link.
    - **Fix:** add Proof at the strip's end. On phones, under the stamp.

21. **FAIL · low · Craft (rhythm)**
    - **Seen in:** `home-1440-light.png`, `x-rare-home-1440-light.png`.
    - **Problem:** at 1440, the 15-minute cards' sub-line wraps to "15 min ·" / "22:15–22:30" beside the wider "12:56" timer. The second row is therefore taller than the first, and a "·" dangles at the line end.
    - **Fix:** let the time sit under the asset, or let the timer take its own line on narrow cards.

22. **FAIL · low · Same words / reachable**
    - **Seen in:** `home-visitor-*`, `series-tabs-tab-activity-*`.
    - **Problem:** Latest calls names this trader "0x408b…9a70" to visitors, while the account is `0.0.11737744` everywhere else. `ownerName` can only map long-zero addresses.
    - **Also:** the House's face is a 16 px badge that is hard to read.
    - **Fix:**
      - Resolve aliases to `0.0.x` on the server, through the mirror, as Send already does.
      - Draw the House face at 20 px or more on its fills.

23. **FAIL · low · Same words**
    - **Seen in:** `x-rare-home-390-dark.png`; `copy/web.ts`.
    - **Problem:** "the house" is lowercase in `NEEDS.waiting` ("$0.57 waiting with the house"), `CALLS.to.body`, `REVIEW.steps.fill` and `fillWaiting`, and `REVIEW.partly`. "The House" is capitalised in the hold note, the ticket, About and the House page.
    - **Fix:** capitalise it everywhere; it is a named agent.

24. **FAIL · low · Same look**
    - **Seen in:** `series-*`, `calls-*`.
    - **Problem:** one result has two stamp styles: "UP WON" in capitals in the strip and Calls ("WON", "LOST"), "Up won" in mixed case in Past rounds.
    - **Fix:** pick one.

25. **FAIL · low · Craft (contrast)**
    - **Seen in:** `series-tabs-tab-past-1440-dark.png`, `series-visitor-390-light.png`; code.
    - **Problem:** two elements are drawn in `neutral3`, about 2.3:1:
      - the "No price" stamp (`series-history.tsx:53`);
      - the segmented control's counts (`kit/segmented.tsx:52`).
    - **Fix:** use `neutral2`.

26. **FAIL · low · Decision 5**
    - **Seen in:** code: `position-model.ts:49–51`, `needs-you.ts:32`.
    - **Problem:** Collect and "A win to collect" appear the moment a won position reads settled and unpaid. Decision 5 waits 60 s after settlement, because the House pays by cursor first.
    - **Fix:** for 60 s after settlement, show "Paying…" instead of Collect.

27. **FAIL · low · Decision 4**
    - **Stale reason** (`x-rare-calls-1440-light.png`): the payment-waiting row offers **Collect $0.57** because the account holds USDC now, yet still says "your account doesn't accept USDC yet".
    - **Missing reason** (`x-rare-home-390-dark.png`): the compact strip on Markets drops every reason, so "$0.57 waiting with the house" says neither why nor what "Collect to another address" is for. Its titles also wrap with a dangling "· $0.57".
    - **Fix:**
      - When Collect is offered here, say "Your account accepts USDC now".
      - Keep the one-line reason for the payment-waiting row in compact mode.

28. **FAIL · low · Craft (touch)**
    - **Seen in:** `series-*-390-*.png`.
    - **Problem:** the Past rounds "Proof" links on phones are 12 px text, about 16 px tall.
    - **Fix:** a 44 px hit area.

29. **FAIL · low · Craft (typography)**
    - **Seen in:** `home-*`, `series-tabs-tab-activity-*`.
    - **Problem:** wrapped Latest calls rows end their first line with a dangling separator ("0x408b…9a70 · live ·").
    - **Fix:** carry the separator to the start of the next line, or drop it at a wrap.

**Notes, not FAILs:**
- **Blank sparklines in phone shots.** In `home-390-*`, `home-visitor-390-*`, `x-loading-home-390-dark`, `x-error-home-390-dark`, five of six cards show no sparkline. The chart draws only while on screen (`window-chart.tsx:418, 483`), so a full-page capture misses them. `x-rare-home-390-dark` and `x-stale-home-390-dark` show all six. Not a defect.
- **The x-loading, x-error and x-history-error shots show a healthy page.** The server renders the board, so `MarketsSkeleton`, `SeriesSkeleton` and both `LoadFailed` blocks (present in code, shaped like the cards) never appear. A board refresh that fails after first paint is silent, though the stream keeps prices live. To shoot them, render without the server board (client navigation, or `initial` set to null), and pick 1m in the chart with history failing.
- **The brief says the ticket shows the stop before side and amount.** The shots show it after (#16).
- **The wide stop said once works.** The hero says the hold in full with See why, and each card reads "Not taking calls · see above" (`home-*`). Latest calls rows wrap between parts and no longer cut "Filled by the House" (#29 is the only nit).

## Rubric

| Line | Result | Shot |
|---|---|---|
| Design quality (x2) | PASS. One calm whole: Uniswap's surfaces and type, one pink action, the Window chart as the signature (dashed line, green above and red below, wash, pulsing head), real asset and USDC logos, and a hold that reads as one state. Contrast issues are under Craft | `series-1440-dark.png`, `home-1440-dark.png`, `calls-1440-light.png` |
| Originality (x2) | PASS. The Series page is the two-panel token page with the owner's Window chart. Markets leads with the live round, not a landing template. It is not weaker than the references `look.md` names. No reference images are filed in `context/design/` for these screens | `series-1440-light.png`, `home-1440-dark.png` |
| Craft | FAIL: #2 (high); #5, #6, #10, #12, #13 (medium); #19, #21, #25, #28, #29 (low). Checked at 390, 1024 and 1440 in light and dark. 1280 is UNKNOWN (not shot), and there the Markets rail moves beside the grid | `x-rare-series-390-dark.png`, `series-ticket-over-390-dark.png` |
| Functionality | FAIL: #1, #3 (high); #7, #11 (medium) | `series-390-light.png`, `series-tabs-past-proof-*` |
| Every state has a shot and a design | FAIL #8, #9. UNKNOWN: loading skeletons, board error, chart-history error (the shots don't reach them), oracle pause, offline, refunded round, the closing minute's ticket, Open live entries | — |
| A "can't" says why and links the fix | PASS on the hero, cards and desktop ticket (hold note + See why); FAIL #1 on phones | `home-1440-dark.png`, `series-390-light.png` |
| Offline said before the wall | UNKNOWN. In code the ticket's button disables when offline (`ticket.tsx:151`); not shot | — |
| A result offers the next action | PASS: results carry Proof and Share; unpaid wins Collect; voided rounds Get my stake back. #20 (low) | `calls-1440-light.png`, `x-rare-series-1440-light.png` |
| Did something: what, where, next; its toast | PASS: "Testnet · Called Up · $0.30 · ETH … · HashScan", "Filled at 73¢ · you get $0.41 if Up", "Up won · $0.57 paid to your wallet · Open", each with the asset logo | `S02-calls/calls-1-chips.png`, `S02-calls/01-connected.png` |
| Waiting item on top | PASS: Needs you tops Markets and Portfolio's Calls. Low #15, #27 | `x-rare-home-390-dark.png`, `x-rare-calls-1440-light.png` |
| First-time tip once | n/a here (the tour has its own review) | — |
| Anyone else in the moment | n/a | — |
| Reachable; mentions linked | PASS: rows link to their series, Proof from every past round and result, Portfolio tabs. Low #22 | `home-1440-light.png` |
| Same words | FAIL #23, #24 (low) | `x-rare-home-390-dark.png` |
| Too much text | FAIL (high) #3: the feed-only Proof sheet says the same 20-word sentence twice, then a third that contradicts it, above a Verify that has nothing to check | `series-tabs-past-proof-390-light.png` |
| Same components; hand-rolled; fake marks; default type; default colour; pills; centring; decoration; copy tells | PASS: Base UI radio, segmented and sheet; real BTC, ETH, HBAR and USDC logos; Inter 485/535 with Geist Mono IDs; no gradients but the account disc; pills only where the system uses them; no blobs; no tells | all |
| Motion with no job | PASS by code: the pulsing head and rolling pill say "live", and both stop under reduced motion (`window-chart.tsx:375, 391`). #12 is the pill's easing showing a stale value | — |

## Acceptance

| Item | Result |
|---|---|
| **l.33 Markets** · Needs you only when something waits | PASS (`x-rare-home-390-dark.png`; absent in `home-*`). At 1440 it is UNKNOWN: `x-rare-home-1440-light.png` is scrolled past it |
| l.33 · Hero live card | PASS for the hold: logo, "BTC up or down / 5 min · 22:20–22:25", Live · ends in, price to beat, live price with change, chart, then the stop instead of Up/Down (`home-1440-dark.png`). Up/Down with cents and pays: UNKNOWN until the House takes calls |
| l.33 · 5 / 15 min control with counts | Control PASS. Counts PASS by code (hidden at zero, and all are zero during the hold); #25 |
| l.33 · 3×2 cards | PASS: logo, price, % from the price to beat, sparkline with the dashed line, ends in, lane line (`home-1440-light.png`). #11, #21. Up/Down UNKNOWN (hold) |
| l.33 · Skeletons shaped like the cards | PASS by code (`MarketsSkeleton`); UNKNOWN as a shot (see notes) |
| l.33 · `oracle-stale` on every button | Said once in the hero, "see above" on cards (`WIDE_STOPS`), as `733e7df` intends. UNKNOWN as a shot |
| l.33 · Visitors see Get started | PASS (nav and ticket, `home-visitor-*`, `series-visitor-*`) |
| l.33 · Never empty | PASS |
| l.33 · Latest calls with House fills and its face | PASS (`home-1440-light.png`); #22, #29 |
| **l.35 Series** · two panels, 360 rail, stacks under 1024 | PASS (`series-1440-*`, `series-1024-*`, `series-390-*`) |
| l.35 · Breadcrumb, header, cadence tabs, Ends in, price to beat, "Up needs" | PASS (`series-1440-light.png`; HBAR in `series-hbar-*`) |
| l.35 · Window chart | PASS for the dashed line, green and red fills, time-left wash, open and close markers, next-round ghost, head with pill, Line/Candles and 1m · 5m · 1h · 1d. Crosshair UNKNOWN (stills). #12 |
| l.35 · Your calls chips | PASS at 1440 (`x-rare-series-1440-light.png`, `S02-calls/calls-1-chips.png`); FAIL #2 at 390 |
| l.35 · Tabs Past rounds · Activity · About | PASS (`series-tabs-*`) |
| l.35 · Phones: 220 px chart, Up/Down bar, ticket sheet with 128 px chart | Chart PASS by code (`h-[220px]`); sheet chart PASS (`h-32`); bar FAIL #1, #6 |
| l.35 · Every round state's header and ticket | Next PASS. Ended PASS ("Waiting for the 22:25:00 price"). Settled PASS, but #20. Refunded, live-closing ticket and live-open ticket UNKNOWN (hold) |
| l.35 · Ticket fits 390×700 | FAIL #5 |
| l.35 · Switcher, Up/Down, amount + presets + Max, readout, button, house line | PASS (`series-ticket-1-390-light.png`); #7, #16, #18, #19 |
| l.35 · Checked as you type | PASS with a side ("The minimum is $0.30 · Use $0.30", "The most per trade is $0.59 on Testnet"); FAIL #17 without one; #7 |
| l.35 · HBAR: "Up also wins on no change" | PASS (`series-hbar-1440-light.png`) |
| l.35 · Open live entries (D46) | PASS by code (`ticket.tsx:309–357`); UNKNOWN as a shot |
| **l.37 Review, steps, toasts** | PASS from the earlier run. The review has Network, Account, Price with the hold ring, Pays, You get, Max loss, Network fee with "this call opens the round" (D52), Spending limit left, the 2¢ line (D53) and Call Up. The steps read "Continue in your wallet · Step 1 of 2", then the fill step with "Back in full in 12 s". Toasts carry the logo, "Testnet ·" and HashScan or Open (`S02-call-v2/next-1-review.png`, `live-2-in-flight.png`, `live-3-placed.png`, `S02-calls/calls-1-chips.png`). A field's error is never a toast: PASS by code. UNKNOWN: the phone review sheet; the held price's expiry (Use new price); `round-live-closed` → Go to the next round; "Still waiting for your wallet"; the win sound |
| **l.39 Your calls and money back** · chips with side, amount, value, Sell back | PASS (`calls-1-chips.png`) |
| l.39 · Sell back's review | PASS (`sell-1-review.png`: House buys at, You get now, You'd get if Up, fee, "At least $0.24 · if the price falls more than 2¢ first, you keep your position") |
| l.39 · `not-sold`, `sell-expired`, `sell-back-closed` | UNKNOWN (no shot) |
| l.39 · Result card, stamp, price and second, Proof | PASS (`calls-4-result.png`, `calls-1440-*`) |
| l.39 · Collect, Get my stake back, payment waiting with Collect to another address | PASS at 1440 (`x-rare-calls-1440-light.png`, `x-rare-series-1440-light.png`). FAIL #2, #10 at 390. #26, #27 |
| l.39 · Fill it myself | UNKNOWN (it needs a live request that waits 8 s, which can't be sent while the House holds) |
| l.39 · Share card | UNKNOWN in this round (earlier `S02-calls/share-*` not re-judged) |
| **l.41 Proof sheet and Past rounds** · 20 per page with open, close, stamp, proof | PASS (20 rows + Older rounds); FAIL #8 |
| l.41 · Proof sheet | FAIL #3, #4. Settled-round parts PASS from the earlier shot (Supra second, PriceGate on HashScan, "Checked against Chainlink on chain", Chainlink round and bps, settle on HashScan). The Supra round per price is PASS by code |
| **l.47 Portfolio** · `/portfolio`, `/portfolio/calls`, `/portfolio/activity` | PASS (they exist and are reachable) |
| l.47 · Positions with Collect, stake back, payments waiting | PASS at 1440 (`x-rare-calls-1440-light.png`); FAIL #10 at 390 |
| l.47 · Activity | FAIL #9 |
| **#3 Journey 1** | UNKNOWN. The House is holding and the test funder isn't in place. Walk it at 390 and 1440, light and dark, after the refill, including the `round-live-closed` branch |
| **#9** · Payment and Claimable states shown, collected by recipient | Rendering PASS (`x-rare-*`). Those rows were added from real ones, so the projection from real events is UNKNOWN |
| #9 · An Activity row for every terminal state | FAIL #9 |
| #9 · Two tabs | UNKNOWN |
| **#10** · Charts open on history then go live | PASS (the grey lead-in before the open marker) |
| #10 · Price within 1.5 s; commits every 200 ms or more | UNKNOWN (timed capture) |
| #10 · Stale numbers show their age, then "Not updating · retry" | FAIL #14, #15. #12 |
| **#13** | FAIL #3, #4. "Every HashScan link opens the right network": PASS by code (`hashscanTx(net, …)`) |
| **Decision 1** (numbers from the chain) | PASS: $0.30 minimum, 53/54/52¢ next-lane prices, the $0.59 testnet per-trade cap; #7 |
| **Decision 2** (waiting) | PASS: the strip says "Waiting for the 22:25:00 price", and `CALLS.waitingPrice` / `recorded` / `settling` exist; table FAIL #8 |
| **Decision 3** (void) | PASS: "Round voided · the refund of $0.30 runs after 23:00" + Get my stake back; then "REFUNDED · $0.30 back in your wallet" (`x-rare-*`, `calls-390-light.png`) |
| **Decision 4** (blocked payment) | PASS: "Payment waiting · your account doesn't accept USDC yet" + Collect to another address, and "claim" stays out of the copy. Low #27 |
| **Decision 5** (Collect after 60 s) | FAIL #26 (low) |
| **Decision 6** (the Kakehiki vault as spender) | PASS by code (`copy/web.ts:382, 441`) |

**Overall: FAIL.**
- **Four high:**
  - #1: the phone bar offers calls during a stop.
  - #2: Your calls overflows and overlaps at 390.
  - #3: the feed-only Proof sheet contradicts itself, and Verify shows "Doesn't match Hedera" with no checks.
  - #4: no archived proof on any round.
- **Nine medium:** #5–#13. #13 is carried and waits on Abu.
- **Sixteen low:** #14–#29.

This is round 1.

**These would settle the UNKNOWNs:**
- after the House refill:
  - live Up/Down on the hero, cards and phone bar;
  - the live-lane ticket, including the closing minute and Open live entries;
  - a call through review and steps on a phone sheet;
  - `round-live-closed`, Use new price, `not-sold`, `sell-expired`, Fill it myself (with the House stopped);
- a refunded round;
- the loading skeletons and board error, shot without the server board;
- chart history failing on 1m;
- offline;
- the 1280 width;
- a quiet round with "from the archived proof" and Verify ✓;
- the journey 1 walk.
